/**
 * Cloudflare Pages Function: /uploads/[filename]
 *
 * Public read-only proxy serving images from the private Cloudflare R2 bucket
 * (`UPLOADS` -> `unmind-uploads`) at https://unmind.pages.dev/uploads/<filename>.
 *
 * Security safeguards:
 * - Keeps the R2 bucket completely private (zero public r2.dev exposure needed).
 * - Strictly validates filenames (no slashes, no `..`, allowed image extensions only).
 * - Forces safe image Content-Type derived from extension + `X-Content-Type-Options: nosniff`.
 * - Supports ETag / If-None-Match conditional responses and immutable caching.
 */

interface R2ObjectBodyLike {
  key: string;
  size: number;
  httpEtag?: string;
  httpMetadata?: {contentType?: string};
  body?: ReadableStream | null;
}

interface R2BucketReadLike {
  get(key: string): Promise<R2ObjectBodyLike | null>;
  head(key: string): Promise<R2ObjectBodyLike | null>;
}

interface CfEnv {
  UPLOADS?: R2BucketReadLike;
}

interface CfEventContext {
  request: Request;
  env: CfEnv;
  params: {filename?: string | string[]};
}

const SAFE_FILENAME_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,120}\.(png|jpg|jpeg|gif|webp)$/i;

function safeContentTypeForFilename(filename: string): string | null {
  const ext = filename.split('.').pop()?.toLowerCase();
  if (ext === 'png') return 'image/png';
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'gif') return 'image/gif';
  if (ext === 'webp') return 'image/webp';
  return null;
}

function buildHeaders(
  filename: string,
  contentType: string,
  size?: number,
  etag?: string
): Headers {
  const headers = new Headers();
  headers.set('Content-Type', contentType);
  if (typeof size === 'number') {
    headers.set('Content-Length', String(size));
  }
  headers.set('Content-Disposition', `inline; filename="${filename}"`);
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Cache-Control', 'public, max-age=31536000, immutable');
  if (etag) {
    headers.set('ETag', etag);
  }
  return headers;
}

export const onRequest = async (context: CfEventContext): Promise<Response> => {
  const {request, env, params} = context;
  const method = request.method.toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') {
    return new Response('Method Not Allowed', {
      status: 405,
      headers: {Allow: 'GET, HEAD', 'X-Content-Type-Options': 'nosniff'},
    });
  }

  if (!env.UPLOADS) {
    return new Response('Storage unavailable', {
      status: 503,
      headers: {'X-Content-Type-Options': 'nosniff'},
    });
  }

  const rawParam = Array.isArray(params.filename) ? params.filename.join('/') : params.filename ?? '';
  let filename = rawParam;
  try {
    filename = decodeURIComponent(rawParam);
  } catch {
    return new Response('Not Found', {status: 404, headers: {'X-Content-Type-Options': 'nosniff'}});
  }

  if (
    !filename ||
    filename.includes('..') ||
    filename.includes('/') ||
    filename.includes('\\') ||
    !SAFE_FILENAME_REGEX.test(filename)
  ) {
    return new Response('Not Found', {status: 404, headers: {'X-Content-Type-Options': 'nosniff'}});
  }

  const contentType = safeContentTypeForFilename(filename);
  if (!contentType) {
    return new Response('Not Found', {status: 404, headers: {'X-Content-Type-Options': 'nosniff'}});
  }

  const object =
    method === 'HEAD' ? await env.UPLOADS.head(filename) : await env.UPLOADS.get(filename);

  if (!object) {
    return new Response('Not Found', {
      status: 404,
      headers: {'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'},
    });
  }

  const ifNoneMatch = request.headers.get('If-None-Match');
  if (ifNoneMatch && object.httpEtag && ifNoneMatch === object.httpEtag) {
    return new Response(null, {
      status: 304,
      headers: buildHeaders(filename, contentType, undefined, object.httpEtag),
    });
  }

  const headers = buildHeaders(filename, contentType, object.size, object.httpEtag);
  if (method === 'HEAD') {
    return new Response(null, {status: 200, headers});
  }

  return new Response(object.body ?? null, {status: 200, headers});
};
