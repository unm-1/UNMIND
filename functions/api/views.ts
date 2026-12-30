/**
 * Cloudflare Pages Function: /api/views
 *
 * Server-side per-item view counter for UNMIND COFFEE.
 * - Accepts POST { itemType, itemId } (max 1 KB JSON body)
 * - Validates itemType allowlist and itemId regex
 * - Verifies the referenced document exists and is publicly visible before incrementing
 *   (prevents junk/arbitrary document IDs from inflating post_views)
 * - Applies isolate-level IP+item cooldown to dampen rapid refresh spam
 * - Atomically increments post_views/{itemType}__{itemId}.count via Firestore REST commit
 * - NEVER returns view counts to visitors (returns only { ok: true })
 */

interface CfEnv {
  FIREBASE_SERVICE_ACCOUNT_JSON?: string;
  FIREBASE_CLIENT_EMAIL?: string;
  FIREBASE_PRIVATE_KEY?: string;
  FIREBASE_PROJECT_ID?: string;
  FIRESTORE_DATABASE_ID?: string;
  RATE_LIMIT_PEPPER?: string;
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

type PostViewType =
  | 'work'
  | 'note'
  | 'receipt'
  | 'notice'
  | 'roasting'
  | 'scrapbook'
  | 'radio';

type FirestoreValue =
  | {stringValue: string}
  | {booleanValue: boolean}
  | {integerValue: string}
  | {timestampValue: string};

interface FirestoreDoc {
  name?: string;
  fields?: Record<string, FirestoreValue>;
}

const EXPECTED_PROJECT_ID = 'gen-lang-client-0787790832';
const EXPECTED_DATABASE_ID = 'ai-studio-unmindcoffeestor-5e9a157d-9a58-49fc-9ebe-8877255f12ab';
const MAX_BODY_BYTES = 1024;
const ITEM_ID_REGEX = /^[a-zA-Z0-9_-]{1,100}$/;
const COOLDOWN_MS = 10 * 60 * 1000; // 10 min per IP + item inside isolate
const MAX_COOLDOWN_ENTRIES = 5000;

const COLLECTION_MAP: Record<
  PostViewType,
  {collection: string; publicCheck: 'isPublic' | 'published'}
> = {
  work: {collection: 'works', publicCheck: 'isPublic'},
  note: {collection: 'notes', publicCheck: 'isPublic'},
  receipt: {collection: 'receipts', publicCheck: 'isPublic'},
  notice: {collection: 'notices', publicCheck: 'isPublic'},
  roasting: {collection: 'roasting', publicCheck: 'isPublic'},
  scrapbook: {collection: 'scrapbook_posts', publicCheck: 'published'},
  radio: {collection: 'radio_tracks', publicCheck: 'isPublic'},
};

const textEncoder = new TextEncoder();
let cachedToken: {token: string; clientEmail: string; expiresAtMs: number} | null = null;
const cooldownMap = new Map<string, number>();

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
    throw new Error('OAuth access token missing');
  }

  const expiresInSec = Number(tokenJson.expires_in ?? 3600);
  cachedToken = {
    token: tokenJson.access_token,
    clientEmail: sa.clientEmail,
    expiresAtMs: nowMs + expiresInSec * 1000,
  };
  return tokenJson.access_token;
}

async function sha256ShortHex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', textEncoder.encode(input));
  return Array.from(new Uint8Array(digest))
    .slice(0, 12)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function pruneCooldowns(nowMs: number) {
  if (cooldownMap.size < MAX_COOLDOWN_ENTRIES) return;
  for (const [k, exp] of cooldownMap.entries()) {
    if (exp <= nowMs) cooldownMap.delete(k);
  }
  if (cooldownMap.size >= MAX_COOLDOWN_ENTRIES) {
    cooldownMap.clear();
  }
}

export async function onRequestPost(context: CfEventContext): Promise<Response> {
  const {request, env} = context;

  const contentLength = Number(request.headers.get('Content-Length') ?? '0');
  if (contentLength > MAX_BODY_BYTES) {
    return jsonResponse(413, {ok: false});
  }

  const sa = resolveServiceAccount(env);
  const dbIds = getDatabaseIds(env);
  if (!sa || !dbIds) {
    return jsonResponse(503, {ok: false});
  }

  let parsed: {itemType?: unknown; itemId?: unknown};
  try {
    const raw = await request.text();
    if (raw.length > MAX_BODY_BYTES) return jsonResponse(413, {ok: false});
    parsed = JSON.parse(raw) as {itemType?: unknown; itemId?: unknown};
  } catch {
    return jsonResponse(400, {ok: false});
  }

  const itemType = typeof parsed.itemType === 'string' ? parsed.itemType.trim() : '';
  const itemId = typeof parsed.itemId === 'string' ? parsed.itemId.trim() : '';
  if (!(itemType in COLLECTION_MAP) || !ITEM_ID_REGEX.test(itemId)) {
    return jsonResponse(400, {ok: false});
  }

  const typed = itemType as PostViewType;
  const viewKey = `${typed}__${itemId}`;
  const nowMs = Date.now();
  const clientIp =
    request.headers.get('CF-Connecting-IP')?.trim() ||
    request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ||
    'unknown';
  const pepper = (env.RATE_LIMIT_PEPPER ?? 'unmind-views').slice(0, 64);
  const cooldownKey = `${await sha256ShortHex(`${pepper}:${clientIp}`)}:${viewKey}`;

  pruneCooldowns(nowMs);
  const blockedUntil = cooldownMap.get(cooldownKey);
  if (blockedUntil && blockedUntil > nowMs) {
    // Cooldown hit: return ok silently without incrementing or leaking state
    return jsonResponse(202, {ok: true});
  }

  try {
    const accessToken = await getGoogleAccessToken(sa);
    const dbBasePath = `projects/${dbIds.projectId}/databases/${dbIds.databaseId}/documents`;
    const meta = COLLECTION_MAP[typed];

    // Verify source item exists and is public before recording a view
    const sourceRes = await fetch(
      `https://firestore.googleapis.com/v1/${dbBasePath}/${meta.collection}/${encodeURIComponent(itemId)}`,
      {
        method: 'GET',
        headers: {Authorization: `Bearer ${accessToken}`},
      }
    );
    if (!sourceRes.ok) {
      return jsonResponse(202, {ok: false});
    }
    const sourceDoc = (await sourceRes.json()) as FirestoreDoc;
    const fields = sourceDoc.fields;
    if (meta.publicCheck === 'published') {
      const statusVal = fields?.status;
      if (!statusVal || !('stringValue' in statusVal) || statusVal.stringValue !== 'published') {
        return jsonResponse(202, {ok: false});
      }
    } else {
      const pubVal = fields?.isPublic;
      if (pubVal && 'booleanValue' in pubVal && pubVal.booleanValue === false) {
        return jsonResponse(202, {ok: false});
      }
    }

    // Atomically increment count & update server timestamps
    const commitRes = await fetch(
      `https://firestore.googleapis.com/v1/${dbBasePath}:commit`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          writes: [
            {
              update: {
                name: `${dbBasePath}/post_views/${viewKey}`,
                fields: {
                  id: {stringValue: viewKey},
                  itemType: {stringValue: typed},
                  itemId: {stringValue: itemId},
                },
              },
              updateMask: {fieldPaths: ['id', 'itemType', 'itemId']},
              updateTransforms: [
                {fieldPath: 'count', increment: {integerValue: '1'}},
                {fieldPath: 'lastViewedAt', setToServerValue: 'REQUEST_TIME'},
                {fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME'},
              ],
            },
          ],
        }),
      }
    );

    if (!commitRes.ok) {
      return jsonResponse(202, {ok: false});
    }

    cooldownMap.set(cooldownKey, nowMs + COOLDOWN_MS);
    return jsonResponse(202, {ok: true});
  } catch {
    return jsonResponse(202, {ok: false});
  }
}

export async function onRequestGet(): Promise<Response> {
  // Never expose counts publicly via GET
  return jsonResponse(405, {ok: false});
}
