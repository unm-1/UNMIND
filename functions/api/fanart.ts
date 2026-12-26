/**
 * Cloudflare Pages Function: /api/fanart
 *
 * Strictly admin-only endpoint for the private Cloudflare R2 bucket `unmind-fanart`
 * (binding: `FANART`). Zero public URLs or unauthenticated reads are allowed.
 *
 * - GET    /api/fanart?action=stats
 *          Returns live R2 object count & total bytes for `unmind-fanart` (and `unmind-uploads`
 *          when bound) against the 8 GB account budget and configurable fanart quota.
 * - GET    /api/fanart?key=<validated_key>[&download=1][&name=<filename>]
 *          Streams original private fanart bytes to verified admins with `private, no-store`.
 * - DELETE /api/fanart?key=<validated_key>&letterId=<optional_id>
 *          Deletes a single fanart object from R2, removes its metadata from Firestore
 *          `letters/{letterId}`, and updates `private_config/fanart_usage`.
 * - DELETE /api/fanart   (JSON body: { letterIds?: string[], keys?: string[] })
 *          Deletes specified letters and all their linked R2 fanart objects cleanly.
 * - POST   /api/fanart?action=reconcile
 *          Recounts all objects in `unmind-fanart` via R2 list() and syncs `fanart_usage`.
 */

interface R2HttpMetadata {
  contentType?: string;
}

interface R2ObjectLike {
  key: string;
  size: number;
  uploaded: Date;
  httpMetadata?: R2HttpMetadata;
  customMetadata?: Record<string, string>;
}

interface R2ObjectBodyLike extends R2ObjectLike {
  body: ReadableStream | null;
  arrayBuffer(): Promise<ArrayBuffer>;
}

interface R2ObjectsLike {
  objects: R2ObjectLike[];
  truncated: boolean;
  cursor?: string;
}

interface R2BucketLike {
  get(key: string): Promise<R2ObjectBodyLike | null>;
  head(key: string): Promise<R2ObjectLike | null>;
  put(
    key: string,
    value: ArrayBuffer | ArrayBufferView | Uint8Array | string | ReadableStream | Blob | null,
    options?: {
      httpMetadata?: R2HttpMetadata;
      customMetadata?: Record<string, string>;
    }
  ): Promise<R2ObjectLike>;
  delete(keys: string | string[]): Promise<void>;
  list(options?: {
    limit?: number;
    cursor?: string;
    prefix?: string;
    include?: Array<'httpMetadata' | 'customMetadata'>;
  }): Promise<R2ObjectsLike>;
}

interface CfEnv {
  FANART?: R2BucketLike;
  UPLOADS?: R2BucketLike;
  PUBLIC_SITE_URL?: string;
  ALLOWED_HOSTNAMES?: string;
  TURNSTILE_ALLOWED_HOSTNAMES?: string;
  FIREBASE_SERVICE_ACCOUNT_JSON?: string;
  FIREBASE_CLIENT_EMAIL?: string;
  FIREBASE_PRIVATE_KEY?: string;
  FIREBASE_PROJECT_ID?: string;
  FIRESTORE_DATABASE_ID?: string;
}

interface CfEventContext {
  request: Request;
  env: CfEnv;
}

interface ServiceAccountCreds {
  projectId: string;
  clientEmail: string;
  privateKeyPem: string;
}

interface JwkKey extends JsonWebKey {
  kid?: string;
  alg?: string;
  use?: string;
}

type FirestoreValue =
  | {stringValue: string}
  | {integerValue: string}
  | {doubleValue: number}
  | {booleanValue: boolean}
  | {timestampValue: string}
  | {nullValue: null}
  | {mapValue: {fields?: Record<string, FirestoreValue>}}
  | {arrayValue: {values?: FirestoreValue[]}};

interface FirestoreDocument {
  name: string;
  fields?: Record<string, FirestoreValue>;
  updateTime?: string;
}

const EXPECTED_PROJECT_ID = 'gen-lang-client-0787790832';
const EXPECTED_DATABASE_ID = 'ai-studio-unmindcoffeestor-5e9a157d-9a58-49fc-9ebe-8877255f12ab';
const DEFAULT_ALLOWED_HOSTNAMES = ['unmind.pages.dev'];
const DEFAULT_PUBLIC_SITE_URL = 'https://unmind.pages.dev';
const ACCOUNT_BUDGET_BYTES = 8 * 1024 * 1024 * 1024; // 8 GB
const DEFAULT_FANART_QUOTA_MB = 2048; // 2 GB
const MAX_FANART_COPY_BYTES = 5 * 1024 * 1024; // 5 MB
const SAFE_FANART_KEY_REGEX = /^fanart\/[a-zA-Z0-9_-]{4,128}\/[a-zA-Z0-9_-]{4,80}\.(jpg|png|webp)$/;
const SAFE_DOC_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

const FIREBASE_JWKS_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

let cachedFsToken: {token: string; clientEmail: string; expiresAtMs: number} | null = null;
let cachedJwks: {keys: JwkKey[]; expiresAtMs: number} | null = null;

function jsonResponse(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'private, no-store, no-cache, must-revalidate',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

function getAllowedHostnames(env: CfEnv): Set<string> {
  const raw = (env.ALLOWED_HOSTNAMES || env.TURNSTILE_ALLOWED_HOSTNAMES || '').trim();
  const configured = raw
    .split(',')
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
  return new Set(configured.length > 0 ? configured : DEFAULT_ALLOWED_HOSTNAMES);
}

function isValidFanartKey(raw: string): boolean {
  if (!raw || raw.startsWith('/') || raw.includes('..') || raw.includes('\\')) return false;
  return SAFE_FANART_KEY_REGEX.test(raw);
}

function contentTypeFromKey(key: string): string {
  const ext = key.split('.').pop()?.toLowerCase();
  if (ext === 'png') return 'image/png';
  if (ext === 'webp') return 'image/webp';
  return 'image/jpeg';
}

function sanitizeDownloadFilename(raw: string | null, key: string): string {
  const ext = key.split('.').pop()?.toLowerCase() || 'jpg';
  const base = (raw ?? '')
    .replace(/[\r\n"\\/]+/g, '')
    .trim()
    .slice(0, 100);
  if (!base) {
    return `fanart.${ext}`;
  }
  if (/\.(png|jpg|jpeg|webp)$/i.test(base)) {
    return base;
  }
  return `${base}.${ext}`;
}

function normalizePublicSiteUrl(raw?: string): string {
  const trimmed = (raw ?? '').trim().replace(/\/+$/, '');
  if (!trimmed) return DEFAULT_PUBLIC_SITE_URL;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return DEFAULT_PUBLIC_SITE_URL;
    }
    return `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}`;
  } catch {
    return DEFAULT_PUBLIC_SITE_URL;
  }
}

function detectImageExtFromBytes(bytes: Uint8Array): 'jpg' | 'png' | 'webp' | null {
  if (bytes.length < 12) return null;
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'png';
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'jpg';
  }
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'webp';
  }
  return null;
}

function resolveServiceAccount(env: CfEnv): ServiceAccountCreds | null {
  const rawJson = (env.FIREBASE_SERVICE_ACCOUNT_JSON ?? '').trim();
  if (rawJson) {
    try {
      const parsed = JSON.parse(rawJson) as Record<string, unknown>;
      const clientEmail = typeof parsed.client_email === 'string' ? parsed.client_email.trim() : '';
      const privateKeyPem = typeof parsed.private_key === 'string' ? parsed.private_key : '';
      const projectId =
        typeof parsed.project_id === 'string' ? parsed.project_id.trim() : EXPECTED_PROJECT_ID;
      if (clientEmail && privateKeyPem && projectId === EXPECTED_PROJECT_ID) {
        return {projectId, clientEmail, privateKeyPem};
      }
      return null;
    } catch {
      return null;
    }
  }
  const clientEmail = (env.FIREBASE_CLIENT_EMAIL ?? '').trim();
  const privateKeyPem = (env.FIREBASE_PRIVATE_KEY ?? '').replace(/\\n/g, '\n');
  const projectId = (env.FIREBASE_PROJECT_ID ?? EXPECTED_PROJECT_ID).trim();
  if (clientEmail && privateKeyPem && projectId === EXPECTED_PROJECT_ID) {
    return {projectId, clientEmail, privateKeyPem};
  }
  return null;
}

function getDatabaseIds(env: CfEnv): {projectId: string; databaseId: string} | null {
  const projectId = (env.FIREBASE_PROJECT_ID ?? EXPECTED_PROJECT_ID).trim();
  const databaseId = (env.FIRESTORE_DATABASE_ID ?? EXPECTED_DATABASE_ID).trim();
  if (projectId !== EXPECTED_PROJECT_ID || databaseId !== EXPECTED_DATABASE_ID) {
    return null;
  }
  return {projectId, databaseId};
}

function base64UrlDecodeToBytes(input: string): Uint8Array<ArrayBuffer> {
  const padded =
    input.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (input.length % 4)) % 4);
  const binary = atob(padded);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function base64UrlEncodeBytes(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlEncodeJson(obj: Record<string, unknown>): string {
  return base64UrlEncodeBytes(textEncoder.encode(JSON.stringify(obj)));
}

function pemToArrayBuffer(pem: string): ArrayBuffer {
  const normalized = pem
    .replace(/\\n/g, '\n')
    .replace(/-----BEGIN PRIVATE KEY-----/g, '')
    .replace(/-----END PRIVATE KEY-----/g, '')
    .replace(/\s+/g, '');
  const binary = atob(normalized);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

async function getFirebaseJwks(): Promise<JwkKey[]> {
  const nowMs = Date.now();
  if (cachedJwks && nowMs < cachedJwks.expiresAtMs) {
    return cachedJwks.keys;
  }
  const res = await fetch(FIREBASE_JWKS_URL);
  if (!res.ok) throw new Error('Failed to fetch Firebase JWKS');
  const data = (await res.json()) as {keys?: JwkKey[]};
  const keys = Array.isArray(data.keys) ? data.keys : [];
  if (keys.length === 0) throw new Error('Empty Firebase JWKS');
  const maxAgeMatch = (res.headers.get('Cache-Control') ?? '').match(/max-age=(\d+)/i);
  const ttlSec = maxAgeMatch ? Math.min(3600, Math.max(60, Number(maxAgeMatch[1]))) : 300;
  cachedJwks = {keys, expiresAtMs: nowMs + ttlSec * 1000};
  return keys;
}

async function verifyFirebaseIdToken(idToken: string): Promise<{uid: string} | null> {
  const parts = idToken.split('.');
  if (parts.length !== 3) return null;
  let header: {alg?: unknown; kid?: unknown};
  let payload: Record<string, unknown>;
  try {
    header = JSON.parse(textDecoder.decode(base64UrlDecodeToBytes(parts[0]))) as {
      alg?: unknown;
      kid?: unknown;
    };
    payload = JSON.parse(textDecoder.decode(base64UrlDecodeToBytes(parts[1]))) as Record<
      string,
      unknown
    >;
  } catch {
    return null;
  }
  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) return null;
  const nowSec = Math.floor(Date.now() / 1000);
  const exp = Number(payload.exp);
  const iat = Number(payload.iat);
  const uid = typeof payload.sub === 'string' ? payload.sub : '';
  if (
    payload.iss !== `https://securetoken.google.com/${EXPECTED_PROJECT_ID}` ||
    payload.aud !== EXPECTED_PROJECT_ID ||
    !Number.isFinite(exp) ||
    exp <= nowSec ||
    !Number.isFinite(iat) ||
    iat > nowSec + 300 ||
    payload.email_verified !== true ||
    !SAFE_DOC_ID_REGEX.test(uid)
  ) {
    return null;
  }
  const keys = await getFirebaseJwks();
  const matchingKey = keys.find((k) => k.kid === header.kid);
  if (!matchingKey) return null;
  const cryptoKey = await crypto.subtle.importKey(
    'jwk',
    matchingKey,
    {name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256'},
    false,
    ['verify']
  );
  const valid = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    base64UrlDecodeToBytes(parts[2]),
    textEncoder.encode(`${parts[0]}.${parts[1]}`)
  );
  return valid ? {uid} : null;
}

async function getGoogleAccessToken(sa: ServiceAccountCreds): Promise<string> {
  const nowMs = Date.now();
  if (
    cachedFsToken &&
    cachedFsToken.clientEmail === sa.clientEmail &&
    nowMs < cachedFsToken.expiresAtMs - 60_000
  ) {
    return cachedFsToken.token;
  }
  const nowSec = Math.floor(nowMs / 1000);
  const unsignedJwt = `${base64UrlEncodeJson({alg: 'RS256', typ: 'JWT'})}.${base64UrlEncodeJson({
    iss: sa.clientEmail,
    scope: 'https://www.googleapis.com/auth/datastore',
    aud: 'https://oauth2.googleapis.com/token',
    iat: nowSec,
    exp: nowSec + 3600,
  })}`;
  const cryptoKey = await crypto.subtle.importKey(
    'pkcs8',
    pemToArrayBuffer(sa.privateKeyPem),
    {name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256'},
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    textEncoder.encode(unsignedJwt)
  );
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: {'Content-Type': 'application/x-www-form-urlencoded'},
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${unsignedJwt}.${base64UrlEncodeBytes(new Uint8Array(sig))}`,
    }).toString(),
  });
  if (!res.ok) throw new Error(`OAuth token exchange failed (${res.status})`);
  const data = (await res.json()) as {access_token?: string; expires_in?: number};
  if (!data.access_token) throw new Error('OAuth token missing');
  cachedFsToken = {
    token: data.access_token,
    clientEmail: sa.clientEmail,
    expiresAtMs: nowMs + Number(data.expires_in ?? 3600) * 1000,
  };
  return data.access_token;
}

async function authorizeAdmin(
  request: Request,
  env: CfEnv
): Promise<
  | {ok: true; uid: string; sa: ServiceAccountCreds; dbIds: {projectId: string; databaseId: string}; accessToken: string}
  | {ok: false; response: Response}
> {
  const sa = resolveServiceAccount(env);
  const dbIds = getDatabaseIds(env);
  if (!sa || !dbIds) {
    return {
      ok: false,
      response: jsonResponse(503, {error: '서버 관리자 인증 환경 변수(FIREBASE_*)가 설정되지 않았습니다.'}),
    };
  }
  const authHeader = request.headers.get('Authorization') ?? '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const idToken = match?.[1]?.trim() ?? '';
  if (!idToken || idToken.length > 4096) {
    return {ok: false, response: jsonResponse(401, {error: '관리자 로그인이 필요합니다.'})};
  }
  let uid = '';
  try {
    const verified = await verifyFirebaseIdToken(idToken);
    if (!verified) {
      return {ok: false, response: jsonResponse(401, {error: '로그인 세션이 만료되었거나 올바르지 않습니다.'})};
    }
    uid = verified.uid;
  } catch {
    return {ok: false, response: jsonResponse(502, {error: '로그인 토큰 검증 중 오류가 발생했습니다.'})};
  }

  try {
    const accessToken = await getGoogleAccessToken(sa);
    const url = `https://firestore.googleapis.com/v1/projects/${dbIds.projectId}/databases/${dbIds.databaseId}/documents/admins/${encodeURIComponent(uid)}`;
    const adminRes = await fetch(url, {headers: {Authorization: `Bearer ${accessToken}`}});
    if (!adminRes.ok) {
      return {ok: false, response: jsonResponse(403, {error: '관리자 권한이 없습니다.'})};
    }
    const doc = (await adminRes.json()) as FirestoreDocument;
    const roleVal = doc.fields?.role;
    if (!roleVal || !('stringValue' in roleVal) || roleVal.stringValue !== 'admin') {
      return {ok: false, response: jsonResponse(403, {error: '관리자 권한이 없습니다.'})};
    }
    return {ok: true, uid, sa, dbIds, accessToken};
  } catch {
    return {ok: false, response: jsonResponse(502, {error: '관리자 권한 확인 중 오류가 발생했습니다.'})};
  }
}

function validateHostAndOrigin(request: Request, env: CfEnv): Response | null {
  const allowedHostnames = getAllowedHostnames(env);
  try {
    const reqHost = new URL(request.url).hostname.toLowerCase();
    if (!allowedHostnames.has(reqHost)) {
      return jsonResponse(403, {error: '허용되지 않은 호스트 요청입니다.'});
    }
  } catch {
    return jsonResponse(400, {error: '잘못된 요청 URL입니다.'});
  }
  const originHeader = request.headers.get('Origin');
  if (originHeader) {
    try {
      const originHost = new URL(originHeader).hostname.toLowerCase();
      if (!allowedHostnames.has(originHost)) {
        return jsonResponse(403, {error: '허용되지 않은 출처(Origin)입니다.'});
      }
    } catch {
      return jsonResponse(403, {error: '잘못된 출처(Origin) 헤더입니다.'});
    }
  }
  return null;
}

function readFsNumber(
  fields: Record<string, FirestoreValue> | undefined,
  key: string,
  fallback: number
): number {
  const val = fields?.[key];
  if (!val) return fallback;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  return fallback;
}

function extractAttachmentKeysFromDoc(doc: FirestoreDocument | undefined): string[] {
  const arr = doc?.fields?.attachments;
  if (!arr || !('arrayValue' in arr) || !Array.isArray(arr.arrayValue.values)) return [];
  const keys: string[] = [];
  for (const entry of arr.arrayValue.values) {
    if (!('mapValue' in entry)) continue;
    const keyVal = entry.mapValue.fields?.key;
    if (keyVal && 'stringValue' in keyVal && isValidFanartKey(keyVal.stringValue)) {
      keys.push(keyVal.stringValue);
    }
  }
  return keys;
}

async function computeBucketUsage(
  bucket: R2BucketLike,
  prefix?: string
): Promise<{totalFiles: number; totalBytes: number; truncated: boolean}> {
  let totalFiles = 0;
  let totalBytes = 0;
  let cursor: string | undefined;
  let truncated = false;
  const maxPages = 20;

  for (let page = 0; page < maxPages; page++) {
    const res = await bucket.list({limit: 1000, cursor, prefix});
    for (const obj of res.objects) {
      totalFiles += 1;
      totalBytes += Number(obj.size) || 0;
    }
    if (!res.truncated || !res.cursor) {
      truncated = false;
      break;
    }
    cursor = res.cursor;
    truncated = true;
  }

  return {totalFiles, totalBytes, truncated};
}

async function writeFanartUsage(
  accessToken: string,
  dbBasePath: string,
  totalFiles: number,
  totalBytes: number
): Promise<void> {
  const docsPath = `${dbBasePath}/documents`;
  await fetch(`https://firestore.googleapis.com/v1/${dbBasePath}/documents:commit`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      writes: [
        {
          update: {
            name: `${docsPath}/private_config/fanart_usage`,
            fields: {
              totalFiles: {integerValue: String(Math.max(0, Math.trunc(totalFiles)))},
              totalBytes: {integerValue: String(Math.max(0, Math.trunc(totalBytes)))},
            },
          },
          updateTransforms: [{fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME'}],
        },
      ],
    }),
  });
}

async function readFanartQuotaMb(
  accessToken: string,
  dbBasePath: string
): Promise<number> {
  const res = await fetch(
    `https://firestore.googleapis.com/v1/${dbBasePath}/documents/private_config/letter_policy`,
    {headers: {Authorization: `Bearer ${accessToken}`}}
  );
  if (!res.ok) return DEFAULT_FANART_QUOTA_MB;
  const doc = (await res.json()) as FirestoreDocument;
  const raw = readFsNumber(doc.fields, 'fanartQuotaMb', DEFAULT_FANART_QUOTA_MB);
  if (!Number.isFinite(raw)) return DEFAULT_FANART_QUOTA_MB;
  return Math.max(50, Math.min(8192, Math.trunc(raw)));
}

export const onRequestGet = async (context: CfEventContext): Promise<Response> => {
  const {request, env} = context;
  const auth = await authorizeAdmin(request, env);
  if (!auth.ok) return auth.response;

  const url = new URL(request.url);
  const action = (url.searchParams.get('action') ?? '').trim().toLowerCase();
  const dbBasePath = `projects/${auth.dbIds.projectId}/databases/${auth.dbIds.databaseId}`;

  if (action === 'stats') {
    const quotaMb = await readFanartQuotaMb(auth.accessToken, dbBasePath);
    if (!env.FANART) {
      return jsonResponse(200, {
        configured: false,
        totalFiles: 0,
        totalBytes: 0,
        quotaMb,
        quotaBytes: quotaMb * 1024 * 1024,
        accountBudgetBytes: ACCOUNT_BUDGET_BYTES,
        uploadsBound: Boolean(env.UPLOADS),
        uploadsBytes: null,
        uploadsFiles: null,
        truncated: false,
      });
    }

    try {
      const [fanartUsage, uploadsUsage] = await Promise.all([
        computeBucketUsage(env.FANART, 'fanart/'),
        env.UPLOADS ? computeBucketUsage(env.UPLOADS) : Promise.resolve(null),
      ]);

      return jsonResponse(200, {
        configured: true,
        totalFiles: fanartUsage.totalFiles,
        totalBytes: fanartUsage.totalBytes,
        quotaMb,
        quotaBytes: quotaMb * 1024 * 1024,
        accountBudgetBytes: ACCOUNT_BUDGET_BYTES,
        uploadsBound: Boolean(env.UPLOADS),
        uploadsBytes: uploadsUsage ? uploadsUsage.totalBytes : null,
        uploadsFiles: uploadsUsage ? uploadsUsage.totalFiles : null,
        truncated: Boolean(fanartUsage.truncated || uploadsUsage?.truncated),
      });
    } catch {
      return jsonResponse(502, {error: 'R2 팬아트 저장 용량을 확인하는 중 오류가 발생했습니다.'});
    }
  }

  // Stream a single private fanart image
  if (!env.FANART) {
    return jsonResponse(503, {error: 'FANART R2 버킷(unmind-fanart)이 아직 연결되지 않았습니다.'});
  }

  const key = (url.searchParams.get('key') ?? '').trim();
  if (!isValidFanartKey(key)) {
    return jsonResponse(400, {error: '유효하지 않은 팬아트 파일 경로입니다.'});
  }

  const obj = await env.FANART.get(key);
  if (!obj || !obj.body) {
    return jsonResponse(404, {error: '요청한 팬아트 이미지를 찾을 수 없습니다.'});
  }

  const mimeType = obj.httpMetadata?.contentType || contentTypeFromKey(key);
  const isDownload = url.searchParams.get('download') === '1';
  const safeName = sanitizeDownloadFilename(url.searchParams.get('name'), key);
  const asciiFallback = safeName.replace(/[^\x20-\x7E]/g, '_') || 'fanart.png';

  const headers = new Headers();
  headers.set('Content-Type', mimeType);
  headers.set('Content-Length', String(obj.size));
  headers.set('Cache-Control', 'private, no-store, no-cache, must-revalidate');
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Pragma', 'no-cache');
  if (isDownload) {
    headers.set(
      'Content-Disposition',
      `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encodeURIComponent(safeName)}`
    );
  } else {
    headers.set('Content-Disposition', 'inline');
  }

  return new Response(obj.body, {status: 200, headers});
};

export const onRequestPost = async (context: CfEventContext): Promise<Response> => {
  const {request, env} = context;
  const hostErr = validateHostAndOrigin(request, env);
  if (hostErr) return hostErr;

  const auth = await authorizeAdmin(request, env);
  if (!auth.ok) return auth.response;

  const url = new URL(request.url);
  const action = (url.searchParams.get('action') ?? '').trim().toLowerCase();

  if (action === 'copy_to_public') {
    if (!env.FANART) {
      return jsonResponse(503, {error: 'FANART R2 버킷(unmind-fanart)이 아직 연결되지 않았습니다.'});
    }
    if (!env.UPLOADS) {
      return jsonResponse(503, {error: 'UPLOADS R2 버킷(unmind-uploads)이 아직 연결되지 않았습니다.'});
    }

    let body: {key?: unknown; consentConfirmed?: unknown; name?: unknown};
    try {
      body = (await request.json()) as {
        key?: unknown;
        consentConfirmed?: unknown;
        name?: unknown;
      };
    } catch {
      return jsonResponse(400, {error: '요청 본문을 읽을 수 없습니다.'});
    }

    if (body.consentConfirmed !== true) {
      return jsonResponse(400, {
        error: '공개 게시 동의를 받은 팬아트임을 확인 체크해 주세요.',
      });
    }

    const key = typeof body.key === 'string' ? body.key.trim() : '';
    if (!isValidFanartKey(key)) {
      return jsonResponse(400, {error: '유효하지 않은 팬아트 파일 경로입니다.'});
    }

    try {
      const sourceObj = await env.FANART.get(key);
      if (!sourceObj) {
        return jsonResponse(404, {error: '원본 팬아트 이미지를 찾을 수 없습니다.'});
      }
      if (sourceObj.size <= 0 || sourceObj.size > MAX_FANART_COPY_BYTES) {
        return jsonResponse(413, {error: '허용된 이미지 크기(5MB)를 초과했습니다.'});
      }

      const bytes = new Uint8Array(await sourceObj.arrayBuffer());
      const detectedExt = detectImageExtFromBytes(bytes);
      if (!detectedExt) {
        return jsonResponse(400, {error: '유효한 JPG, PNG, WebP 이미지 형식이 아닙니다.'});
      }

      const contentType =
        detectedExt === 'png'
          ? 'image/png'
          : detectedExt === 'webp'
            ? 'image/webp'
            : 'image/jpeg';

      const stamp = new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14);
      const rand = crypto.randomUUID().replace(/[^a-zA-Z0-9]/g, '').slice(0, 10);
      const destFilename = `scrapbook-fanart-${stamp}-${rand}.${detectedExt}`;
      const destKey = `images/${destFilename}`;
      const rawName = typeof body.name === 'string' ? body.name : '';
      const originalName = sanitizeDownloadFilename(rawName || null, key);

      await env.UPLOADS.put(destKey, bytes, {
        httpMetadata: {contentType},
        customMetadata: {
          category: 'images',
          source: 'scrapbook-fanart',
          originalName,
          uploadedAt: new Date().toISOString(),
        },
      });

      const publicSiteUrl = normalizePublicSiteUrl(env.PUBLIC_SITE_URL);
      return jsonResponse(201, {
        ok: true,
        key: destKey,
        url: `${publicSiteUrl}/uploads/${destKey}`,
        size: bytes.length,
        contentType,
        originalName,
      });
    } catch {
      return jsonResponse(502, {error: '팬아트 이미지를 공개 저장소로 복사하지 못했습니다.'});
    }
  }

  if (action !== 'reconcile') {
    return jsonResponse(400, {error: '지원하지 않는 요청입니다.'});
  }
  if (!env.FANART) {
    return jsonResponse(503, {error: 'FANART R2 버킷(unmind-fanart)이 아직 연결되지 않았습니다.'});
  }

  try {
    const dbBasePath = `projects/${auth.dbIds.projectId}/databases/${auth.dbIds.databaseId}`;
    const fanartUsage = await computeBucketUsage(env.FANART, 'fanart/');
    await writeFanartUsage(
      auth.accessToken,
      dbBasePath,
      fanartUsage.totalFiles,
      fanartUsage.totalBytes
    );
    return jsonResponse(200, {
      ok: true,
      totalFiles: fanartUsage.totalFiles,
      totalBytes: fanartUsage.totalBytes,
      truncated: fanartUsage.truncated,
    });
  } catch {
    return jsonResponse(502, {error: '저장 용량 재계산 중 오류가 발생했습니다.'});
  }
};

export const onRequestDelete = async (context: CfEventContext): Promise<Response> => {
  const {request, env} = context;
  const hostErr = validateHostAndOrigin(request, env);
  if (hostErr) return hostErr;

  const auth = await authorizeAdmin(request, env);
  if (!auth.ok) return auth.response;

  if (!env.FANART) {
    return jsonResponse(503, {error: 'FANART R2 버킷(unmind-fanart)이 아직 연결되지 않았습니다.'});
  }

  const dbBasePath = `projects/${auth.dbIds.projectId}/databases/${auth.dbIds.databaseId}`;
  const docsPath = `${dbBasePath}/documents`;
  const url = new URL(request.url);

  let singleKey = (url.searchParams.get('key') ?? '').trim();
  let singleLetterId = (url.searchParams.get('letterId') ?? '').trim();
  let letterIds: string[] = [];

  if (!singleKey) {
    try {
      const body = (await request.json()) as {
        key?: unknown;
        letterId?: unknown;
        letterIds?: unknown;
      };
      if (typeof body.key === 'string') singleKey = body.key.trim();
      if (typeof body.letterId === 'string') singleLetterId = body.letterId.trim();
      if (Array.isArray(body.letterIds)) {
        letterIds = body.letterIds
          .filter((id): id is string => typeof id === 'string' && SAFE_DOC_ID_REGEX.test(id))
          .slice(0, 100);
      }
    } catch {
      return jsonResponse(400, {error: '삭제 대상 정보를 읽을 수 없습니다.'});
    }
  }

  // Case 1: Delete a single attachment from a letter (keeps the letter itself)
  if (singleKey) {
    if (!isValidFanartKey(singleKey)) {
      return jsonResponse(400, {error: '유효하지 않은 팬아트 파일 경로입니다.'});
    }

    let removedBytes = 0;
    try {
      const head = await env.FANART.head(singleKey);
      if (head) removedBytes = Number(head.size) || 0;
      await env.FANART.delete(singleKey);
    } catch {
      return jsonResponse(502, {error: 'R2에서 첨부 이미지를 삭제하지 못했습니다.'});
    }

    if (singleLetterId && SAFE_DOC_ID_REGEX.test(singleLetterId)) {
      try {
        const docUrl = `https://firestore.googleapis.com/v1/${docsPath}/letters/${encodeURIComponent(singleLetterId)}`;
        const docRes = await fetch(docUrl, {headers: {Authorization: `Bearer ${auth.accessToken}`}});
        if (docRes.ok) {
          const letterDoc = (await docRes.json()) as FirestoreDocument;
          const arrVal = letterDoc.fields?.attachments;
          const remaining: FirestoreValue[] = [];
          if (arrVal && 'arrayValue' in arrVal && Array.isArray(arrVal.arrayValue.values)) {
            for (const entry of arrVal.arrayValue.values) {
              if (!('mapValue' in entry)) continue;
              const k = entry.mapValue.fields?.key;
              if (k && 'stringValue' in k && k.stringValue === singleKey) {
                continue;
              }
              remaining.push(entry);
            }
          }
          await fetch(`https://firestore.googleapis.com/v1/${dbBasePath}/documents:commit`, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${auth.accessToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              writes: [
                {
                  update: {
                    name: `${docsPath}/letters/${singleLetterId}`,
                    fields: {
                      attachments: {arrayValue: {values: remaining}},
                      hasAttachments: {booleanValue: remaining.length > 0},
                    },
                  },
                  updateMask: {fieldPaths: ['attachments', 'hasAttachments']},
                  updateTransforms: [{fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME'}],
                },
              ],
            }),
          });
        }
      } catch {
        // R2 file already deleted; surface non-blocking info
      }
    }

    // Sync fanart_usage counter accurately
    try {
      const usage = await computeBucketUsage(env.FANART, 'fanart/');
      await writeFanartUsage(auth.accessToken, dbBasePath, usage.totalFiles, usage.totalBytes);
    } catch {
      // ignore non-critical counter sync failure
    }

    return jsonResponse(200, {
      ok: true,
      deletedKey: singleKey,
      removedBytes,
    });
  }

  // Case 2: Permanently delete letters AND all linked R2 fanart images
  if (letterIds.length === 0) {
    return jsonResponse(400, {error: '삭제할 쪽지 또는 이미지 정보가 없습니다.'});
  }

  try {
    const batchRes = await fetch(`https://firestore.googleapis.com/v1/${dbBasePath}/documents:batchGet`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${auth.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        documents: letterIds.map((id) => `${docsPath}/letters/${id}`),
      }),
    });
    if (!batchRes.ok) {
      return jsonResponse(502, {error: '삭제할 쪽지 정보를 조회하지 못했습니다.'});
    }

    const batchItems = (await batchRes.json()) as Array<{found?: FirestoreDocument}>;
    const keysToDelete: string[] = [];
    for (const item of batchItems) {
      if (item.found) {
        keysToDelete.push(...extractAttachmentKeysFromDoc(item.found));
      }
    }

    // Delete R2 objects first so no orphan images remain
    if (keysToDelete.length > 0) {
      const uniqueKeys = Array.from(new Set(keysToDelete));
      for (let i = 0; i < uniqueKeys.length; i += 100) {
        await env.FANART.delete(uniqueKeys.slice(i, i + 100));
      }
    }

    // Delete Firestore letter documents
    const commitRes = await fetch(`https://firestore.googleapis.com/v1/${dbBasePath}/documents:commit`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${auth.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        writes: letterIds.map((id) => ({delete: `${docsPath}/letters/${id}`})),
      }),
    });

    if (!commitRes.ok) {
      return jsonResponse(502, {error: '쪽지 문서 삭제 중 오류가 발생했습니다.'});
    }

    // Sync fanart_usage counter accurately when images were removed
    if (keysToDelete.length > 0) {
      try {
        const usage = await computeBucketUsage(env.FANART, 'fanart/');
        await writeFanartUsage(auth.accessToken, dbBasePath, usage.totalFiles, usage.totalBytes);
      } catch {
        // ignore non-critical sync error
      }
    }

    return jsonResponse(200, {
      ok: true,
      deletedLetters: letterIds.length,
      deletedFiles: keysToDelete.length,
    });
  } catch {
    return jsonResponse(502, {error: '쪽지 및 첨부 이미지 삭제 처리 중 오류가 발생했습니다.'});
  }
};

export const onRequest = async (context: CfEventContext): Promise<Response> => {
  if (context.request.method === 'GET') return onRequestGet(context);
  if (context.request.method === 'POST') return onRequestPost(context);
  if (context.request.method === 'DELETE') return onRequestDelete(context);
  return jsonResponse(405, {error: '지원하지 않는 HTTP 메서드입니다.'});
};
