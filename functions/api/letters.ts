/**
 * Cloudflare Pages Function: /api/letters
 *
 * Anonymous visitor letter submission endpoint for UNMIND COFFEE.
 * - Verifies Cloudflare Turnstile token + allowed hostname server-side
 * - Authenticates to the existing Firestore database via Service Account JWT (Web Crypto RS256)
 * - Runs a Firestore readWrite transaction enforcing:
 *   1) Admin reception policy ON (both site_settings.lettersEnabled & letter_policy.acceptingLetters)
 *   2) Same-visitor cooldown interval (default 60s), daily IP cap (default 5), daily global cap (default 1000)
 *   3) Idempotent deduplication & strict text-only 500-char limit (zero file attachments)
 * - Fails closed if required Cloudflare Secrets are not yet configured
 */

interface CfEnv {
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET_KEY?: string;
  FIREBASE_SERVICE_ACCOUNT_JSON?: string;
  FIREBASE_CLIENT_EMAIL?: string;
  FIREBASE_PRIVATE_KEY?: string;
  FIREBASE_PROJECT_ID?: string;
  FIRESTORE_DATABASE_ID?: string;
  RATE_LIMIT_PEPPER?: string;
  TURNSTILE_ALLOWED_HOSTNAMES?: string;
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
  createTime?: string;
  updateTime?: string;
}

interface BatchGetResponseItem {
  found?: FirestoreDocument;
  missing?: string;
  readTime?: string;
}

const EXPECTED_PROJECT_ID = 'gen-lang-client-0787790832';
const EXPECTED_DATABASE_ID = 'ai-studio-unmindcoffeestor-5e9a157d-9a58-49fc-9ebe-8877255f12ab';
const DEFAULT_ALLOWED_HOSTNAMES = ['unmind.pages.dev'];
const ALLOWED_TOPICS = new Set([
  '작품 감상',
  '바리스타에게 응원',
  '희망 메뉴 / 장르 제안',
  '기타 문의',
]);
const MAX_REQUEST_BYTES = 16_384;
const MAX_MESSAGE_CHARS = 500;
const MAX_NICKNAME_CHARS = 32;

const textEncoder = new TextEncoder();

// Isolate-level OAuth access token cache (per client_email)
let cachedToken: {token: string; clientEmail: string; expiresAtMs: number} | null = null;

function jsonResponse(
  status: number,
  body: Record<string, unknown>,
  extraHeaders?: Record<string, string>
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store, no-cache, must-revalidate',
      'X-Content-Type-Options': 'nosniff',
      ...(extraHeaders ?? {}),
    },
  });
}

function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.trunc(n)));
}

function sanitizeText(raw: string, maxLen: number): string {
  // Normalize line endings, strip angle brackets and non-printable control chars (keep \n and \t)
  const cleaned = raw
    .replace(/\r\n?/g, '\n')
    .replace(/[<>]/g, '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim();
  return Array.from(cleaned).slice(0, maxLen).join('');
}

function getAllowedHostnames(env: CfEnv): Set<string> {
  const configured = (env.TURNSTILE_ALLOWED_HOSTNAMES ?? '')
    .split(',')
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
  if (configured.length > 0) {
    return new Set(configured);
  }
  return new Set(DEFAULT_ALLOWED_HOSTNAMES);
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
  // Restrict strictly to the existing project & database ID
  if (projectId !== EXPECTED_PROJECT_ID || databaseId !== EXPECTED_DATABASE_ID) {
    return null;
  }
  return {projectId, databaseId};
}

function isServerConfigured(env: CfEnv): boolean {
  const turnstileSecret = (env.TURNSTILE_SECRET_KEY ?? '').trim();
  const pepper = (env.RATE_LIMIT_PEPPER ?? '').trim();
  const sa = resolveServiceAccount(env);
  const dbIds = getDatabaseIds(env);
  return Boolean(turnstileSecret && pepper.length >= 32 && sa && dbIds);
}

function base64UrlEncodeBytes(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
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

async function getGoogleAccessToken(sa: ServiceAccountCreds): Promise<string> {
  const nowMs = Date.now();
  if (
    cachedToken &&
    cachedToken.clientEmail === sa.clientEmail &&
    nowMs < cachedToken.expiresAtMs - 60_000
  ) {
    return cachedToken.token;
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
    throw new Error('OAuth access token missing in response');
  }

  const expiresInSec = Number(tokenJson.expires_in ?? 3600);
  cachedToken = {
    token: tokenJson.access_token,
    clientEmail: sa.clientEmail,
    expiresAtMs: nowMs + expiresInSec * 1000,
  };
  return tokenJson.access_token;
}

async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    textEncoder.encode(secret),
    {name: 'HMAC', hash: 'SHA-256'},
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, textEncoder.encode(message));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function sha256Hex(message: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', textEncoder.encode(message));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function getKstDateKey(nowMs: number): string {
  // Korea Standard Time (UTC+9, no DST)
  return new Date(nowMs + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

function extractClientIp(request: Request): string {
  const cfIp = request.headers.get('CF-Connecting-IP')?.trim();
  if (cfIp) return cfIp;
  const xff = request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim();
  if (xff) return xff;
  return '';
}

function readFsString(fields: Record<string, FirestoreValue> | undefined, key: string): string {
  const val = fields?.[key];
  if (val && 'stringValue' in val) return val.stringValue;
  return '';
}

function readFsBool(
  fields: Record<string, FirestoreValue> | undefined,
  key: string,
  fallback: boolean
): boolean {
  const val = fields?.[key];
  if (val && 'booleanValue' in val) return val.booleanValue;
  return fallback;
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

function readFsMap(
  fields: Record<string, FirestoreValue> | undefined,
  key: string
): Record<string, FirestoreValue> | undefined {
  const val = fields?.[key];
  if (val && 'mapValue' in val) return val.mapValue.fields;
  return undefined;
}

function buildDbBasePath(projectId: string, databaseId: string): string {
  return `projects/${projectId}/databases/${databaseId}`;
}

async function firestoreRequest<T>(
  accessToken: string,
  dbBasePath: string,
  endpoint: string,
  body: Record<string, unknown>
): Promise<{ok: boolean; status: number; data: T | null}> {
  const res = await fetch(`https://firestore.googleapis.com/v1/${dbBasePath}/${endpoint}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  let data: T | null = null;
  try {
    data = (await res.json()) as T;
  } catch {
    data = null;
  }
  return {ok: res.ok, status: res.status, data};
}

function parseReceptionPolicy(
  siteSettingsDoc?: FirestoreDocument,
  letterPolicyDoc?: FirestoreDocument
): {
  acceptingLetters: boolean;
  intervalSeconds: number;
  dailyPerIpLimit: number;
  dailyGlobalLimit: number;
  retentionDays: number;
} {
  const settingsPayload = readFsMap(siteSettingsDoc?.fields, 'payload');
  const lettersEnabled = readFsBool(settingsPayload, 'lettersEnabled', false);
  const policyAccepting = readFsBool(letterPolicyDoc?.fields, 'acceptingLetters', false);

  return {
    // Both site_settings.lettersEnabled AND private_config/letter_policy.acceptingLetters must be explicitly true
    acceptingLetters: Boolean(siteSettingsDoc && letterPolicyDoc && lettersEnabled && policyAccepting),
    intervalSeconds: clampInt(readFsNumber(letterPolicyDoc?.fields, 'intervalSeconds', 60), 60, 5, 86400),
    dailyPerIpLimit: clampInt(readFsNumber(letterPolicyDoc?.fields, 'dailyPerIpLimit', 5), 5, 1, 100),
    dailyGlobalLimit: clampInt(readFsNumber(letterPolicyDoc?.fields, 'dailyGlobalLimit', 1000), 1000, 1, 10000),
    retentionDays: clampInt(readFsNumber(letterPolicyDoc?.fields, 'retentionDays', 2), 2, 1, 30),
  };
}

async function verifyTurnstileServerSide(params: {
  secret: string;
  token: string;
  clientIp: string;
  allowedHostnames: Set<string>;
}): Promise<{ok: boolean; reason?: string}> {
  const form = new URLSearchParams({
    secret: params.secret,
    response: params.token,
  });
  if (params.clientIp) {
    form.set('remoteip', params.clientIp);
  }

  const verifyRes = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    headers: {'Content-Type': 'application/x-www-form-urlencoded'},
    body: form.toString(),
  });

  if (!verifyRes.ok) {
    return {ok: false, reason: 'verify_http_error'};
  }

  const verifyData = (await verifyRes.json()) as {
    success?: boolean;
    hostname?: string;
    action?: string;
  };

  if (verifyData.success !== true) {
    return {ok: false, reason: 'invalid_token'};
  }

  const verifiedHost = (verifyData.hostname ?? '').trim().toLowerCase();
  if (!verifiedHost || !params.allowedHostnames.has(verifiedHost)) {
    return {ok: false, reason: 'hostname_mismatch'};
  }

  if (verifyData.action && verifyData.action !== 'submit_letter') {
    return {ok: false, reason: 'action_mismatch'};
  }

  return {ok: true};
}

export const onRequestGet = async (context: CfEventContext): Promise<Response> => {
  if (!isServerConfigured(context.env)) {
    return jsonResponse(200, {
      configured: false,
      acceptingLetters: false,
      turnstileRequired: true,
    });
  }

  const sa = resolveServiceAccount(context.env);
  const dbIds = getDatabaseIds(context.env);
  if (!sa || !dbIds) {
    return jsonResponse(200, {
      configured: false,
      acceptingLetters: false,
      turnstileRequired: true,
    });
  }

  try {
    const accessToken = await getGoogleAccessToken(sa);
    const dbBasePath = buildDbBasePath(dbIds.projectId, dbIds.databaseId);
    const docsPath = `${dbBasePath}/documents`;

    const batchRes = await firestoreRequest<BatchGetResponseItem[]>(
      accessToken,
      dbBasePath,
      'documents:batchGet',
      {
        documents: [
          `${docsPath}/public_config/site_settings`,
          `${docsPath}/private_config/letter_policy`,
        ],
      }
    );

    if (!batchRes.ok || !Array.isArray(batchRes.data)) {
      return jsonResponse(200, {
        configured: false,
        acceptingLetters: false,
        turnstileRequired: true,
        reason: 'db_access_error',
      });
    }

    const siteSettingsDoc = batchRes.data.find((item) =>
      item.found?.name.endsWith('/public_config/site_settings')
    )?.found;
    const letterPolicyDoc = batchRes.data.find((item) =>
      item.found?.name.endsWith('/private_config/letter_policy')
    )?.found;

    const policy = parseReceptionPolicy(siteSettingsDoc, letterPolicyDoc);

    return jsonResponse(200, {
      configured: true,
      acceptingLetters: policy.acceptingLetters,
      turnstileRequired: true,
      limits: {
        intervalSeconds: policy.intervalSeconds,
        dailyPerIpLimit: policy.dailyPerIpLimit,
        dailyGlobalLimit: policy.dailyGlobalLimit,
      },
    });
  } catch {
    return jsonResponse(200, {
      configured: false,
      acceptingLetters: false,
      turnstileRequired: true,
      reason: 'db_auth_error',
    });
  }
};

export const onRequestPost = async (context: CfEventContext): Promise<Response> => {
  const {request, env} = context;

  // 1. Fail closed unless all server secrets & DB scope are properly configured
  if (!isServerConfigured(env)) {
    return jsonResponse(503, {
      code: 'NOT_CONFIGURED',
      error: '서버 보안 환경 변수가 아직 등록되지 않아 익명 쪽지 전송이 비활성화되어 있습니다.',
    });
  }

  const sa = resolveServiceAccount(env);
  const dbIds = getDatabaseIds(env);
  const turnstileSecret = (env.TURNSTILE_SECRET_KEY ?? '').trim();
  const pepper = (env.RATE_LIMIT_PEPPER ?? '').trim();
  if (!sa || !dbIds || !turnstileSecret || pepper.length < 32) {
    return jsonResponse(503, {
      code: 'NOT_CONFIGURED',
      error: '서버 보안 설정이 완료되지 않아 익명 쪽지를 전송할 수 없습니다.',
    });
  }

  // 2. Origin & Request Host verification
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

  // 3. Enforce JSON text-only request & strict size limit (zero attachments)
  const contentType = (request.headers.get('Content-Type') ?? '').toLowerCase();
  if (!contentType.includes('application/json')) {
    return jsonResponse(415, {error: '텍스트(JSON) 형식의 요청만 허용됩니다.'});
  }

  const contentLengthHeader = request.headers.get('Content-Length');
  if (contentLengthHeader && Number(contentLengthHeader) > MAX_REQUEST_BYTES) {
    return jsonResponse(413, {error: '요청 크기가 허용 한도를 초과했습니다.'});
  }

  let rawBody = '';
  try {
    rawBody = await request.text();
  } catch {
    return jsonResponse(400, {error: '요청 본문을 읽을 수 없습니다.'});
  }
  if (rawBody.length > MAX_REQUEST_BYTES) {
    return jsonResponse(413, {error: '요청 크기가 허용 한도를 초과했습니다.'});
  }

  let parsedBody: unknown;
  try {
    parsedBody = JSON.parse(rawBody);
  } catch {
    return jsonResponse(400, {error: '올바른 JSON 형식이 아닙니다.'});
  }

  if (typeof parsedBody !== 'object' || parsedBody === null || Array.isArray(parsedBody)) {
    return jsonResponse(400, {error: '잘못된 요청 형식입니다.'});
  }

  const body = parsedBody as Record<string, unknown>;

  // Block any attachment/media fields explicitly
  if (
    'attachments' in body ||
    'attachment' in body ||
    'files' in body ||
    'file' in body ||
    'image' in body ||
    'media' in body
  ) {
    return jsonResponse(400, {error: '익명 쪽지는 텍스트 전용이며 이미지나 파일 첨부는 허용되지 않습니다.'});
  }

  if (
    typeof body.message !== 'string' ||
    typeof body.topic !== 'string' ||
    typeof body.turnstileToken !== 'string' ||
    (body.nickname !== undefined && typeof body.nickname !== 'string') ||
    (body.clientRequestId !== undefined && typeof body.clientRequestId !== 'string')
  ) {
    return jsonResponse(400, {error: '입력값 형식이 올바르지 않습니다.'});
  }

  const cleanTopic = sanitizeText(body.topic, 48);
  if (!ALLOWED_TOPICS.has(cleanTopic)) {
    return jsonResponse(400, {error: '유효하지 않은 편지 주제입니다.'});
  }

  const cleanNickname = sanitizeText(body.nickname ?? '', MAX_NICKNAME_CHARS) || '익명의 단골 손님';
  const cleanMessage = sanitizeText(body.message, MAX_MESSAGE_CHARS + 1);
  const messageChars = Array.from(cleanMessage);
  if (messageChars.length === 0) {
    return jsonResponse(400, {error: '쪽지 내용을 입력해 주세요.'});
  }
  if (messageChars.length > MAX_MESSAGE_CHARS || cleanMessage.length > MAX_MESSAGE_CHARS) {
    return jsonResponse(400, {error: `쪽지는 최대 ${MAX_MESSAGE_CHARS}자까지 작성할 수 있습니다.`});
  }

  const turnstileToken = body.turnstileToken.trim();
  if (turnstileToken.length < 10 || turnstileToken.length > 4096) {
    return jsonResponse(400, {error: '보안 검증 토큰이 누락되었거나 올바르지 않습니다.'});
  }

  const rawRequestId = (body.clientRequestId ?? '').trim();
  const clientRequestId = /^[a-zA-Z0-9_-]{8,64}$/.test(rawRequestId) ? rawRequestId : '';

  // 4. Verify Cloudflare Turnstile token + hostname server-side
  const clientIp = extractClientIp(request);
  if (!clientIp) {
    return jsonResponse(400, {error: '요청 출처를 확인할 수 없어 전송할 수 없습니다.'});
  }

  try {
    const turnstileCheck = await verifyTurnstileServerSide({
      secret: turnstileSecret,
      token: turnstileToken,
      clientIp,
      allowedHostnames,
    });
    if (!turnstileCheck.ok) {
      return jsonResponse(403, {
        code: 'TURNSTILE_FAILED',
        error: '보안 검증(Turnstile)에 실패했습니다. 잠시 후 다시 인증해 주세요.',
      });
    }
  } catch {
    return jsonResponse(502, {error: '보안 검증 서버와 통신하는 중 오류가 발생했습니다.'});
  }

  // 5. Compute privacy-preserving keyed HMAC hash & KST daily buckets
  const senderHash = await hmacSha256Hex(pepper, clientIp);
  const nowMs = Date.now();
  const kstDateKey = getKstDateKey(nowMs);
  const ipBucketId = `ip_${kstDateKey}_${senderHash.slice(0, 32)}`;
  const globalBucketId = `global_${kstDateKey}`;

  let letterId = '';
  if (clientRequestId) {
    const idDigest = await sha256Hex(`${senderHash}:${clientRequestId}`);
    letterId = `ltr_${idDigest.slice(0, 24)}`;
  } else {
    const rand = crypto.randomUUID().replace(/[^a-zA-Z0-9]/g, '').slice(0, 12);
    letterId = `ltr_${nowMs.toString(36)}_${rand}`;
  }

  // 6. Execute transactional policy + rate limit check + atomic commit on existing Firestore DB
  try {
    const accessToken = await getGoogleAccessToken(sa);
    const dbBasePath = buildDbBasePath(dbIds.projectId, dbIds.databaseId);
    const docsPath = `${dbBasePath}/documents`;

    const maxAttempts = 2;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const loopNowMs = Date.now();
      const txRes = await firestoreRequest<{transaction?: string}>(
        accessToken,
        dbBasePath,
        'documents:beginTransaction',
        {options: {readWrite: {}}}
      );
      if (!txRes.ok || !txRes.data?.transaction) {
        return jsonResponse(503, {error: '데이터베이스 트랜잭션을 시작하지 못했습니다.'});
      }
      const tx = txRes.data.transaction;

      const rollbackTx = async () => {
        await firestoreRequest(accessToken, dbBasePath, 'documents:rollback', {
          transaction: tx,
        }).catch(() => undefined);
      };

      const batchRes = await firestoreRequest<BatchGetResponseItem[]>(
        accessToken,
        dbBasePath,
        'documents:batchGet',
        {
          documents: [
            `${docsPath}/public_config/site_settings`,
            `${docsPath}/private_config/letter_policy`,
            `${docsPath}/rate_limits/${ipBucketId}`,
            `${docsPath}/rate_limits/${globalBucketId}`,
          ],
          transaction: tx,
        }
      );

      if (!batchRes.ok || !Array.isArray(batchRes.data)) {
        await rollbackTx();
        return jsonResponse(503, {error: '쪽지 수신 정책을 확인하지 못했습니다.'});
      }

      const findDoc = (suffix: string) =>
        batchRes.data!.find((item) => item.found?.name.endsWith(suffix))?.found;

      const siteSettingsDoc = findDoc('/public_config/site_settings');
      const letterPolicyDoc = findDoc('/private_config/letter_policy');
      const ipBucketDoc = findDoc(`/rate_limits/${ipBucketId}`);
      const globalBucketDoc = findDoc(`/rate_limits/${globalBucketId}`);

      const policy = parseReceptionPolicy(siteSettingsDoc, letterPolicyDoc);
      if (!policy.acceptingLetters) {
        await rollbackTx();
        return jsonResponse(403, {
          code: 'LETTERS_DISABLED',
          error: '현재 관리자가 익명 쪽지 수신을 일시 중단해 두었습니다.',
        });
      }

      // Check per-visitor cooldown (60s) & daily cap (5)
      let nextIpCount = 1;
      if (ipBucketDoc && readFsString(ipBucketDoc.fields, 'dateKey') === kstDateKey) {
        const currentIpCount = readFsNumber(ipBucketDoc.fields, 'count', 0);
        const lastSentAtMs = readFsNumber(ipBucketDoc.fields, 'lastSentAtMs', 0);
        const prevReqId = readFsString(ipBucketDoc.fields, 'lastClientRequestId');

        if (clientRequestId && prevReqId && prevReqId === clientRequestId) {
          await rollbackTx();
          return jsonResponse(409, {
            code: 'DUPLICATE_REQUEST',
            error: '이미 접수된 쪽지입니다. 중복 전송이 방지되었습니다.',
          });
        }

        const elapsedMs = loopNowMs - lastSentAtMs;
        const intervalMs = policy.intervalSeconds * 1000;
        if (lastSentAtMs > 0 && elapsedMs < intervalMs) {
          const waitSec = Math.max(1, Math.ceil((intervalMs - elapsedMs) / 1000));
          await rollbackTx();
          return jsonResponse(
            429,
            {
              code: 'COOLDOWN_ACTIVE',
              retryAfterSeconds: waitSec,
              error: `연속 전송 제한 중입니다. ${waitSec}초 후 다시 전송해 주세요.`,
            },
            {'Retry-After': String(waitSec)}
          );
        }

        if (currentIpCount >= policy.dailyPerIpLimit) {
          await rollbackTx();
          return jsonResponse(429, {
            code: 'DAILY_IP_LIMIT',
            error: `하루 최대 전송 가능 건수(${policy.dailyPerIpLimit}건)를 초과했습니다. 내일 다시 이용해 주세요.`,
          });
        }
        nextIpCount = currentIpCount + 1;
      }

      // Check daily global cap (1,000)
      let nextGlobalCount = 1;
      if (globalBucketDoc && readFsString(globalBucketDoc.fields, 'dateKey') === kstDateKey) {
        const currentGlobalCount = readFsNumber(globalBucketDoc.fields, 'count', 0);
        if (currentGlobalCount >= policy.dailyGlobalLimit) {
          await rollbackTx();
          return jsonResponse(429, {
            code: 'DAILY_GLOBAL_LIMIT',
            error: `오늘 카페 우편함의 일일 수신 한도(${policy.dailyGlobalLimit}건)가 모두 찼습니다.`,
          });
        }
        nextGlobalCount = currentGlobalCount + 1;
      }

      const expiresAtIso = new Date(loopNowMs + policy.retentionDays * 86_400_000).toISOString();

      const ipBucketFields: Record<string, FirestoreValue> = {
        dateKey: {stringValue: kstDateKey},
        count: {integerValue: String(nextIpCount)},
        lastSentAtMs: {integerValue: String(loopNowMs)},
        expiresAt: {timestampValue: expiresAtIso},
      };
      if (clientRequestId) {
        ipBucketFields.lastClientRequestId = {stringValue: clientRequestId};
      }

      const commitBody = {
        transaction: tx,
        writes: [
          {
            currentDocument: ipBucketDoc
              ? {updateTime: ipBucketDoc.updateTime}
              : {exists: false},
            update: {
              name: `${docsPath}/rate_limits/${ipBucketId}`,
              fields: ipBucketFields,
            },
            updateTransforms: [{fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME'}],
          },
          {
            currentDocument: globalBucketDoc
              ? {updateTime: globalBucketDoc.updateTime}
              : {exists: false},
            update: {
              name: `${docsPath}/rate_limits/${globalBucketId}`,
              fields: {
                dateKey: {stringValue: kstDateKey},
                count: {integerValue: String(nextGlobalCount)},
                lastSentAtMs: {integerValue: String(loopNowMs)},
                expiresAt: {timestampValue: expiresAtIso},
              },
            },
            updateTransforms: [{fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME'}],
          },
          {
            currentDocument: {exists: false},
            update: {
              name: `${docsPath}/letters/${letterId}`,
              fields: {
                id: {stringValue: letterId},
                nickname: {stringValue: cleanNickname},
                topic: {stringValue: cleanTopic},
                message: {stringValue: cleanMessage},
                status: {stringValue: 'unread'},
                isStarred: {booleanValue: false},
                senderHash: {stringValue: senderHash},
                source: {stringValue: 'server-api'},
              },
            },
            updateTransforms: [
              {fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME'},
              {fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME'},
            ],
          },
        ],
      };

      const commitRes = await firestoreRequest<Record<string, unknown>>(
        accessToken,
        dbBasePath,
        'documents:commit',
        commitBody
      );

      if (commitRes.ok) {
        return jsonResponse(201, {
          ok: true,
          id: letterId,
          message: '익명 쪽지가 바리스타의 우편함에 안전하게 전달되었습니다.',
        });
      }

      await rollbackTx();

      // Retry once if transaction aborted or precondition raced due to concurrent request
      if ((commitRes.status === 409 || commitRes.status === 400) && attempt < maxAttempts) {
        continue;
      }

      if (commitRes.status === 409) {
        return jsonResponse(409, {
          code: 'CONFLICT',
          error: '동시 요청이 감지되어 중복 전송을 차단했습니다. 잠시 후 다시 시도해 주세요.',
        });
      }

      return jsonResponse(502, {
        error: '쪽지를 저장하는 중 데이터베이스 오류가 발생했습니다.',
      });
    }

    return jsonResponse(429, {
      error: '요청이 몰려 잠시 후 다시 시도해 주세요.',
    });
  } catch {
    return jsonResponse(502, {
      error: '서버 인증 또는 데이터베이스 처리 중 오류가 발생했습니다.',
    });
  }
};

export const onRequest = async (context: CfEventContext): Promise<Response> => {
  if (context.request.method === 'GET') {
    return onRequestGet(context);
  }
  if (context.request.method === 'POST') {
    return onRequestPost(context);
  }
  return jsonResponse(
    405,
    {error: '지원하지 않는 HTTP 메서드입니다.'},
    {Allow: 'GET, POST'}
  );
};
