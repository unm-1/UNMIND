/**
 * Cloudflare Pages Function: /api/uploads
 *
 * Admin-only unified Cloudflare R2 media management endpoint
 * (`UPLOADS` binding -> `unmind-uploads` private bucket).
 *
 * Supported categories (new uploads only; legacy root image keys remain untouched):
 * - images : PNG/JPG/GIF/WebP, max 5 MB  -> stored at `images/<safe_filename>`
 * - dots   : PNG/JPG/GIF/WebP, max 5 MB  -> stored at `dots/<safe_filename>`
 * - audio  : MP3, max 20 MB              -> stored at `audio/<safe_filename>`
 * - lyrics : LRC, max 1 MB               -> stored at `lyrics/<safe_filename>`
 *
 * - GET    /api/uploads?category=all|images|dots|audio|lyrics&limit=100&cursor=...
 * - POST   /api/uploads  (multipart/form-data: file, category, hint?)
 * - DELETE /api/uploads?key=<validated_key>  (or JSON body { key })
 *
 * Public reads are served separately at /uploads/[[path]] with HTTP Range support
 * so the R2 bucket stays completely private.
 *
 * Security safeguards:
 * - Every method requires a valid Firebase ID Token (RS256 verified via Google JWKS)
 *   with `email_verified === true` AND Firestore `admins/{uid}.role === 'admin'`.
 * - Mutating methods (POST, DELETE) verify Request Host and Origin against allowed hostnames.
 * - Magic-byte / structural validation per media category (SVG/HTML/JS/PDF/executables blocked).
 * - Server-generated collision-free ASCII filenames prevent path traversal and overwrites.
 */

type MediaCategory = 'images' | 'dots' | 'audio' | 'lyrics';

interface R2HttpMetadata {
  contentType?: string;
}

interface R2ObjectLike {
  key: string;
  size: number;
  uploaded: Date;
  httpEtag?: string;
  httpMetadata?: R2HttpMetadata;
  customMetadata?: Record<string, string>;
}

interface R2ObjectsLike {
  objects: R2ObjectLike[];
  truncated: boolean;
  cursor?: string;
}

interface R2BucketLike {
  get(key: string): Promise<R2ObjectLike | null>;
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

interface FirestoreDocument {
  name: string;
  fields?: Record<string, {stringValue?: string}>;
}

const EXPECTED_PROJECT_ID = 'gen-lang-client-0787790832';
const EXPECTED_DATABASE_ID = 'ai-studio-unmindcoffeestor-5e9a157d-9a58-49fc-9ebe-8877255f12ab';
const DEFAULT_ALLOWED_HOSTNAMES = ['unmind.pages.dev'];
const DEFAULT_PUBLIC_SITE_URL = 'https://unmind.pages.dev';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_AUDIO_BYTES = 20 * 1024 * 1024; // 20 MB
const MAX_LYRICS_BYTES = 1 * 1024 * 1024; // 1 MB
const MAX_MULTIPART_OVERHEAD_BYTES = 512 * 1024;

const ALLOWED_CATEGORIES = new Set<MediaCategory>(['images', 'dots', 'audio', 'lyrics']);
const SAFE_BASENAME_IMAGE_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,120}\.(png|jpg|jpeg|gif|webp)$/i;
const SAFE_BASENAME_AUDIO_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,120}\.mp3$/i;
const SAFE_BASENAME_LYRICS_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,120}\.lrc$/i;

const FIREBASE_JWKS_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

const EXT_TO_CONTENT_TYPE: Record<'png' | 'jpg' | 'gif' | 'webp' | 'mp3' | 'lrc', string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  mp3: 'audio/mpeg',
  lrc: 'text/plain; charset=utf-8',
};

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();
const strictUtf8Decoder = new TextDecoder('utf-8', {fatal: true});

let cachedFsToken: {token: string; clientEmail: string; expiresAtMs: number} | null = null;
let cachedJwks: {keys: JwkKey[]; expiresAtMs: number} | null = null;

function jsonResponse(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store, no-cache, must-revalidate',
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

function parseMediaCategory(raw: string | null | undefined, fallback: MediaCategory): MediaCategory {
  const cleaned = (raw ?? '').trim().toLowerCase();
  if (ALLOWED_CATEGORIES.has(cleaned as MediaCategory)) {
    return cleaned as MediaCategory;
  }
  return fallback;
}

function isValidMediaKey(raw: string): boolean {
  if (!raw || raw.startsWith('/') || raw.includes('..') || raw.includes('\\')) {
    return false;
  }
  const parts = raw.split('/');
  if (parts.length === 1) {
    // Legacy root images only (kept intact without migration)
    return SAFE_BASENAME_IMAGE_REGEX.test(parts[0]);
  }
  if (parts.length === 2) {
    const [cat, filename] = parts;
    if (cat === 'images' || cat === 'dots') return SAFE_BASENAME_IMAGE_REGEX.test(filename);
    if (cat === 'audio') return SAFE_BASENAME_AUDIO_REGEX.test(filename);
    if (cat === 'lyrics') return SAFE_BASENAME_LYRICS_REGEX.test(filename);
  }
  return false;
}

function inferCategoryFromKey(
  key: string,
  customMetadata?: Record<string, string>
): {category: MediaCategory; isLegacy: boolean; filename: string} {
  const parts = key.split('/');
  if (parts.length === 2 && ALLOWED_CATEGORIES.has(parts[0] as MediaCategory)) {
    return {
      category: parts[0] as MediaCategory,
      isLegacy: false,
      filename: parts[1],
    };
  }
  const metaCat = customMetadata?.category?.trim().toLowerCase();
  const category = ALLOWED_CATEGORIES.has(metaCat as MediaCategory)
    ? (metaCat as MediaCategory)
    : 'images';
  return {category, isLegacy: true, filename: key};
}

function contentTypeFromKey(key: string): string {
  const ext = key.split('.').pop()?.toLowerCase();
  if (ext === 'png') return 'image/png';
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'gif') return 'image/gif';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'mp3') return 'audio/mpeg';
  if (ext === 'lrc') return 'text/plain; charset=utf-8';
  return 'application/octet-stream';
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
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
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
  if (!res.ok) {
    throw new Error('Failed to fetch Firebase public signing keys');
  }
  const data = (await res.json()) as {keys?: JwkKey[]};
  const keys = Array.isArray(data.keys) ? data.keys : [];
  if (keys.length === 0) {
    throw new Error('Firebase JWKS contained no keys');
  }

  const cacheControl = res.headers.get('Cache-Control') ?? '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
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

  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
    return null;
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const expectedIss = `https://securetoken.google.com/${EXPECTED_PROJECT_ID}`;
  const exp = Number(payload.exp);
  const iat = Number(payload.iat);
  const uid = typeof payload.sub === 'string' ? payload.sub : '';

  if (
    payload.iss !== expectedIss ||
    payload.aud !== EXPECTED_PROJECT_ID ||
    !Number.isFinite(exp) ||
    exp <= nowSec ||
    !Number.isFinite(iat) ||
    iat > nowSec + 300 ||
    payload.email_verified !== true ||
    !/^[a-zA-Z0-9_-]{1,128}$/.test(uid)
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

  const signedBytes = textEncoder.encode(`${parts[0]}.${parts[1]}`);
  const signatureBytes = base64UrlDecodeToBytes(parts[2]);
  const valid = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    signatureBytes,
    signedBytes
  );
  if (!valid) return null;

  return {uid};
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
  const headerB64 = base64UrlEncodeJson({alg: 'RS256', typ: 'JWT'});
  const claimB64 = base64UrlEncodeJson({
    iss: sa.clientEmail,
    scope: 'https://www.googleapis.com/auth/datastore',
    aud: 'https://oauth2.googleapis.com/token',
    iat: nowSec,
    exp: nowSec + 3600,
  });
  const unsignedJwt = `${headerB64}.${claimB64}`;

  const cryptoKey = await crypto.subtle.importKey(
    'pkcs8',
    pemToArrayBuffer(sa.privateKeyPem),
    {name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256'},
    false,
    ['sign']
  );
  const signatureBuffer = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    textEncoder.encode(unsignedJwt)
  );
  const assertion = `${unsignedJwt}.${base64UrlEncodeBytes(new Uint8Array(signatureBuffer))}`;

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: {'Content-Type': 'application/x-www-form-urlencoded'},
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }).toString(),
  });
  if (!tokenRes.ok) {
    throw new Error(`OAuth token exchange failed (${tokenRes.status})`);
  }
  const tokenJson = (await tokenRes.json()) as {access_token?: string; expires_in?: number};
  if (!tokenJson.access_token) {
    throw new Error('OAuth access token missing');
  }
  cachedFsToken = {
    token: tokenJson.access_token,
    clientEmail: sa.clientEmail,
    expiresAtMs: nowMs + Number(tokenJson.expires_in ?? 3600) * 1000,
  };
  return tokenJson.access_token;
}

async function verifyIsFirestoreAdmin(
  uid: string,
  sa: ServiceAccountCreds,
  dbIds: {projectId: string; databaseId: string}
): Promise<boolean> {
  const accessToken = await getGoogleAccessToken(sa);
  const url = `https://firestore.googleapis.com/v1/projects/${dbIds.projectId}/databases/${dbIds.databaseId}/documents/admins/${encodeURIComponent(uid)}`;
  const res = await fetch(url, {
    method: 'GET',
    headers: {Authorization: `Bearer ${accessToken}`},
  });
  if (!res.ok) return false;
  const doc = (await res.json()) as FirestoreDocument;
  return doc.fields?.role?.stringValue === 'admin';
}

function validateHostAndOrigin(request: Request, env: CfEnv): Response | null {
  const allowedHostnames = getAllowedHostnames(env);
  let requestHost = '';
  try {
    requestHost = new URL(request.url).hostname.toLowerCase();
  } catch {
    return jsonResponse(400, {error: '잘못된 요청 URL입니다.'});
  }
  if (!allowedHostnames.has(requestHost)) {
    return jsonResponse(403, {error: '허용되지 않은 호스트 요청입니다.'});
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

async function authorizeAdmin(
  request: Request,
  env: CfEnv
): Promise<{ok: true; uid: string} | {ok: false; response: Response}> {
  const sa = resolveServiceAccount(env);
  const dbIds = getDatabaseIds(env);
  if (!sa || !dbIds) {
    return {
      ok: false,
      response: jsonResponse(503, {
        code: 'AUTH_NOT_CONFIGURED',
        error: '서버 관리자 인증 환경 변수(FIREBASE_*)가 아직 설정되지 않았습니다.',
      }),
    };
  }

  const authHeader = request.headers.get('Authorization') ?? '';
  const tokenMatch = authHeader.match(/^Bearer\s+(.+)$/i);
  const idToken = tokenMatch?.[1]?.trim() ?? '';
  if (!idToken || idToken.length > 4096) {
    return {
      ok: false,
      response: jsonResponse(401, {error: '관리자 로그인이 필요합니다.'}),
    };
  }

  let uid = '';
  try {
    const tokenInfo = await verifyFirebaseIdToken(idToken);
    if (!tokenInfo) {
      return {
        ok: false,
        response: jsonResponse(401, {error: '로그인 세션이 만료되었거나 올바르지 않습니다.'}),
      };
    }
    uid = tokenInfo.uid;
  } catch {
    return {
      ok: false,
      response: jsonResponse(502, {error: '로그인 토큰 검증 중 오류가 발생했습니다.'}),
    };
  }

  try {
    const isAdmin = await verifyIsFirestoreAdmin(uid, sa, dbIds);
    if (!isAdmin) {
      return {
        ok: false,
        response: jsonResponse(403, {error: '관리자 계정만 이용할 수 있는 기능입니다.'}),
      };
    }
  } catch {
    return {
      ok: false,
      response: jsonResponse(502, {error: '관리자 권한 확인 중 오류가 발생했습니다.'}),
    };
  }

  return {ok: true, uid};
}

function detectImageExtension(bytes: Uint8Array): 'png' | 'jpg' | 'gif' | 'webp' | null {
  if (bytes.length < 12) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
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

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'jpg';
  }

  // GIF87a / GIF89a
  if (
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) &&
    bytes[5] === 0x61
  ) {
    return 'gif';
  }

  // WebP: RIFF....WEBP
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

function isValidMp3Bytes(bytes: Uint8Array): boolean {
  if (bytes.length < 10) return false;

  // 1) ID3v2 header: "ID3" + major version (2..4) + revision + synchsafe 4-byte size
  if (
    bytes[0] === 0x49 &&
    bytes[1] === 0x44 &&
    bytes[2] === 0x33 &&
    bytes[3] >= 2 &&
    bytes[3] <= 4 &&
    bytes[4] !== 0xff &&
    bytes[6] < 0x80 &&
    bytes[7] < 0x80 &&
    bytes[8] < 0x80 &&
    bytes[9] < 0x80
  ) {
    return true;
  }

  // 2) Raw MPEG Layer III frame sync (allow skipping minor leading padding)
  const scanLimit = Math.min(bytes.length - 4, 4096);
  for (let i = 0; i < scanLimit; i++) {
    const b0 = bytes[i];
    const b1 = bytes[i + 1];
    const b2 = bytes[i + 2];
    if (b0 !== 0xff || (b1 & 0xe0) !== 0xe0) continue;
    const versionBits = (b1 >> 3) & 0x03; // 01 is reserved
    const layerBits = (b1 >> 1) & 0x03; // 01 is Layer III
    const bitrateIdx = (b2 >> 4) & 0x0f; // 1111 is invalid
    const sampleRateIdx = (b2 >> 2) & 0x03; // 11 is reserved
    if (versionBits !== 1 && layerBits === 1 && bitrateIdx !== 0x0f && sampleRateIdx !== 0x03) {
      return true;
    }
  }

  return false;
}

function isValidLrcContent(bytes: Uint8Array, originalFilename: string): boolean {
  if (!/\.lrc$/i.test(originalFilename)) return false;
  if (bytes.length < 4) return false;

  // Reject binary null bytes
  for (let i = 0; i < bytes.length; i++) {
    if (bytes[i] === 0x00) return false;
  }

  let decoded: string;
  try {
    decoded = strictUtf8Decoder.decode(bytes);
  } catch {
    return false;
  }

  const trimmed = decoded.replace(/^\uFEFF/, '').trim();
  if (!trimmed) return false;

  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('<!doctype') ||
    lower.startsWith('<html') ||
    lower.startsWith('<svg') ||
    lower.startsWith('<script') ||
    lower.includes('<script')
  ) {
    return false;
  }

  const hasTimestamp = /\[\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?\]/.test(trimmed);
  const hasMetadataTag = /^\[(ti|ar|al|au|by|offset|re|ve|length|la):/im.test(trimmed);
  return hasTimestamp || hasMetadataTag;
}

function sanitizeHint(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24);
  return cleaned || 'file';
}

function sanitizeOriginalName(raw: string): string {
  return raw
    .replace(/[\r\n\t\u0000-\u001f\u007f<>]/g, '')
    .trim()
    .slice(0, 120);
}

function buildSafeFilename(hint: string, ext: string): string {
  const kstDate = new Date(Date.now() + 9 * 3600 * 1000)
    .toISOString()
    .slice(0, 10)
    .replace(/-/g, '');
  const randBytes = new Uint8Array(6);
  crypto.getRandomValues(randBytes);
  const randHex = Array.from(randBytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `${kstDate}_${sanitizeHint(hint)}_${randHex}.${ext}`;
}

export const onRequestGet = async (context: CfEventContext): Promise<Response> => {
  const {request, env} = context;
  if (!env.UPLOADS) {
    return jsonResponse(503, {
      code: 'R2_NOT_BOUND',
      error: 'Cloudflare R2 버킷 바인딩(UPLOADS -> unmind-uploads)이 아직 설정되지 않았습니다.',
    });
  }

  const authCheck = await authorizeAdmin(request, env);
  if (!authCheck.ok) return authCheck.response;

  const url = new URL(request.url);
  const rawCategory = (url.searchParams.get('category') ?? 'all').trim().toLowerCase();
  const categoryFilter: MediaCategory | 'all' = ALLOWED_CATEGORIES.has(rawCategory as MediaCategory)
    ? (rawCategory as MediaCategory)
    : 'all';
  const rawLimit = Number(url.searchParams.get('limit') ?? '100');
  const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(200, Math.trunc(rawLimit))) : 100;
  const cursorParam = (url.searchParams.get('cursor') ?? '').trim();

  // For dots/audio/lyrics we can use R2 prefix directly; images includes legacy root keys.
  const prefix =
    categoryFilter === 'dots' || categoryFilter === 'audio' || categoryFilter === 'lyrics'
      ? `${categoryFilter}/`
      : undefined;

  try {
    const listed = await env.UPLOADS.list({
      limit,
      prefix,
      cursor: cursorParam || undefined,
      include: ['httpMetadata', 'customMetadata'],
    });

    const publicSiteUrl = normalizePublicSiteUrl(env.PUBLIC_SITE_URL);
    const items = listed.objects
      .filter((obj) => isValidMediaKey(obj.key))
      .map((obj) => {
        const meta = inferCategoryFromKey(obj.key, obj.customMetadata);
        return {
          key: obj.key,
          filename: meta.filename,
          category: meta.category,
          isLegacy: meta.isLegacy,
          url: `${publicSiteUrl}/uploads/${obj.key}`,
          size: obj.size,
          contentType: obj.httpMetadata?.contentType || contentTypeFromKey(obj.key),
          originalName: obj.customMetadata?.originalName || '',
          uploadedAt:
            obj.customMetadata?.uploadedAt ||
            (obj.uploaded instanceof Date ? obj.uploaded.toISOString() : ''),
        };
      })
      .filter((item) => categoryFilter === 'all' || item.category === categoryFilter)
      .sort((a, b) => (b.uploadedAt || '').localeCompare(a.uploadedAt || ''));

    return jsonResponse(200, {
      ok: true,
      items,
      truncated: listed.truncated,
      cursor: listed.truncated ? listed.cursor ?? null : null,
    });
  } catch {
    return jsonResponse(502, {error: 'R2 미디어 목록을 불러오지 못했습니다.'});
  }
};

export const onRequestPost = async (context: CfEventContext): Promise<Response> => {
  const {request, env} = context;
  if (!env.UPLOADS) {
    return jsonResponse(503, {
      code: 'R2_NOT_BOUND',
      error: 'Cloudflare R2 버킷 바인딩(UPLOADS -> unmind-uploads)이 아직 설정되지 않았습니다.',
    });
  }

  const originErr = validateHostAndOrigin(request, env);
  if (originErr) return originErr;

  const authCheck = await authorizeAdmin(request, env);
  if (!authCheck.ok) return authCheck.response;

  const contentTypeHeader = (request.headers.get('Content-Type') ?? '').toLowerCase();
  if (!contentTypeHeader.includes('multipart/form-data')) {
    return jsonResponse(415, {error: 'multipart/form-data 업로드 요청만 허용됩니다.'});
  }

  const contentLength = Number(request.headers.get('Content-Length') ?? '0');
  if (contentLength > MAX_AUDIO_BYTES + MAX_MULTIPART_OVERHEAD_BYTES) {
    return jsonResponse(413, {error: '최대 업로드 용량(음악 20MB / 이미지 5MB / 가사 1MB)을 초과했습니다.'});
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return jsonResponse(400, {error: '업로드 데이터를 읽을 수 없습니다.'});
  }

  const entry = formData.get('file');
  if (!(entry instanceof File)) {
    return jsonResponse(400, {error: '업로드할 파일이 없습니다.'});
  }
  if (entry.size <= 0) {
    return jsonResponse(400, {error: '빈 파일은 업로드할 수 없습니다.'});
  }

  const rawCategory =
    typeof formData.get('category') === 'string' ? String(formData.get('category')) : 'images';
  const category = parseMediaCategory(rawCategory, 'images');
  const maxBytes =
    category === 'audio'
      ? MAX_AUDIO_BYTES
      : category === 'lyrics'
        ? MAX_LYRICS_BYTES
        : MAX_IMAGE_BYTES;

  if (entry.size > maxBytes) {
    const label =
      category === 'audio'
        ? 'MP3 음악 파일은 최대 20MB까지'
        : category === 'lyrics'
          ? 'LRC 가사 파일은 최대 1MB까지'
          : '이미지는 최대 5MB까지';
    return jsonResponse(413, {error: `${label} 업로드할 수 있습니다.`});
  }

  const buffer = await entry.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  if (bytes.byteLength <= 0) {
    return jsonResponse(400, {error: '빈 파일은 업로드할 수 없습니다.'});
  }
  if (bytes.byteLength > maxBytes) {
    return jsonResponse(413, {error: '허용된 최대 파일 크기를 초과했습니다.'});
  }

  let ext: 'png' | 'jpg' | 'gif' | 'webp' | 'mp3' | 'lrc';
  if (category === 'images' || category === 'dots') {
    const detected = detectImageExtension(bytes);
    if (!detected) {
      return jsonResponse(415, {
        error: 'PNG, JPG, GIF, WebP 이미지 파일만 업로드할 수 있습니다. (SVG 차단)',
      });
    }
    ext = detected;
  } else if (category === 'audio') {
    const nameLooksMp3 = /\.mp3$/i.test(entry.name);
    if (!nameLooksMp3 || !isValidMp3Bytes(bytes)) {
      return jsonResponse(415, {
        error: '올바른 MP3 음악 파일만 업로드할 수 있습니다.',
      });
    }
    ext = 'mp3';
  } else {
    if (!isValidLrcContent(bytes, entry.name)) {
      return jsonResponse(415, {
        error: 'UTF-8 형식의 유효한 LRC 가사 파일(.lrc)만 업로드할 수 있습니다.',
      });
    }
    ext = 'lrc';
  }

  const hintRaw = typeof formData.get('hint') === 'string' ? String(formData.get('hint')) : '';
  const filename = buildSafeFilename(hintRaw || entry.name, ext);
  const objectKey = `${category}/${filename}`;
  const contentType = EXT_TO_CONTENT_TYPE[ext];
  const uploadedAt = new Date().toISOString();
  const originalName = sanitizeOriginalName(entry.name);

  try {
    await env.UPLOADS.put(objectKey, buffer, {
      httpMetadata: {contentType},
      customMetadata: {
        category,
        originalName,
        uploadedBy: authCheck.uid,
        uploadedAt,
      },
    });
  } catch {
    return jsonResponse(502, {error: 'R2 버킷에 파일을 저장하지 못했습니다.'});
  }

  const publicSiteUrl = normalizePublicSiteUrl(env.PUBLIC_SITE_URL);
  return jsonResponse(201, {
    ok: true,
    key: objectKey,
    filename,
    category,
    isLegacy: false,
    url: `${publicSiteUrl}/uploads/${objectKey}`,
    size: bytes.byteLength,
    contentType,
    originalName,
    uploadedAt,
  });
};

export const onRequestDelete = async (context: CfEventContext): Promise<Response> => {
  const {request, env} = context;
  if (!env.UPLOADS) {
    return jsonResponse(503, {
      code: 'R2_NOT_BOUND',
      error: 'Cloudflare R2 버킷 바인딩(UPLOADS -> unmind-uploads)이 아직 설정되지 않았습니다.',
    });
  }

  const originErr = validateHostAndOrigin(request, env);
  if (originErr) return originErr;

  const authCheck = await authorizeAdmin(request, env);
  if (!authCheck.ok) return authCheck.response;

  const url = new URL(request.url);
  let targetKey = (url.searchParams.get('key') ?? '').trim();

  if (!targetKey) {
    const contentType = (request.headers.get('Content-Type') ?? '').toLowerCase();
    if (contentType.includes('application/json')) {
      try {
        const body = (await request.json()) as {key?: unknown};
        if (typeof body.key === 'string') {
          targetKey = body.key.trim();
        }
      } catch {
        return jsonResponse(400, {error: '잘못된 삭제 요청 형식입니다.'});
      }
    }
  }

  if (!isValidMediaKey(targetKey)) {
    return jsonResponse(400, {error: '유효하지 않은 파일 경로입니다.'});
  }

  try {
    const existing = await env.UPLOADS.head(targetKey);
    if (!existing) {
      return jsonResponse(404, {error: '삭제할 파일을 찾을 수 없습니다.'});
    }
    await env.UPLOADS.delete(targetKey);
    return jsonResponse(200, {ok: true, deleted: targetKey});
  } catch {
    return jsonResponse(502, {error: 'R2에서 파일을 삭제하지 못했습니다.'});
  }
};

export const onRequest = async (context: CfEventContext): Promise<Response> => {
  if (context.request.method === 'GET') {
    return onRequestGet(context);
  }
  if (context.request.method === 'POST') {
    return onRequestPost(context);
  }
  if (context.request.method === 'DELETE') {
    return onRequestDelete(context);
  }
  return jsonResponse(405, {error: '지원하지 않는 HTTP 메서드입니다.'});
};
