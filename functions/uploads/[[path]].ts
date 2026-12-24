/**
 * Cloudflare Pages Function: /uploads/[[path]]
 *
 * Public read-only proxy serving media from the private Cloudflare R2 bucket
 * (`UPLOADS` -> `unmind-uploads`) at:
 * - Legacy root images : /uploads/<filename>.(png|jpg|jpeg|gif|webp)
 * - Categorized media  : /uploads/<images|dots|audio|lyrics>/<filename>.<ext>
 *
 * Security & Streaming safeguards:
 * - Keeps the R2 bucket completely private (zero public r2.dev exposure needed).
 * - Strictly validates path segments (no `..`, `\`, extra nesting, or disallowed extensions).
 * - Forces safe Content-Type derived strictly from extension + `X-Content-Type-Options: nosniff`.
 * - Full HTTP Range (`206 Partial Content` / `416 Range Not Satisfiable`) support for MP3 seeking.
 * - Supports ETag / If-None-Match / If-Range conditional responses and immutable caching.
 */

interface R2RangeOption {
  offset?: number;
  length?: number;
  suffix?: number;
}

interface R2ObjectBodyLike {
  key: string;
  size: number;
  httpEtag?: string;
  httpMetadata?: {contentType?: string};
  body?: ReadableStream | null;
}

interface R2BucketReadLike {
  get(key: string, options?: {range?: R2RangeOption}): Promise<R2ObjectBodyLike | null>;
  head(key: string): Promise<R2ObjectBodyLike | null>;
}

interface CfEnv {
  UPLOADS?: R2BucketReadLike;
}

interface CfEventContext {
  request: Request;
  env: CfEnv;
  params: {path?: string | string[]};
}

const IMAGE_EXT_REGEX = /^(png|jpg|jpeg|gif|webp)$/i;
const SAFE_BASENAME_IMAGE_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,120}\.(png|jpg|jpeg|gif|webp)$/i;
const SAFE_BASENAME_AUDIO_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,120}\.mp3$/i;
const SAFE_BASENAME_LYRICS_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,120}\.lrc$/i;
const ALLOWED_CATEGORIES = new Set(['images', 'dots', 'audio', 'lyrics']);

function safeContentTypeForKey(key: string): string | null {
  const ext = key.split('.').pop()?.toLowerCase();
  if (ext === 'png') return 'image/png';
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'gif') return 'image/gif';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'mp3') return 'audio/mpeg';
  if (ext === 'lrc') return 'text/plain; charset=utf-8';
  return null;
}

function resolveValidatedKey(rawParam: string | string[] | undefined): {
  key: string;
  filename: string;
  contentType: string;
} | null {
  const segments = Array.isArray(rawParam)
    ? rawParam
    : typeof rawParam === 'string' && rawParam.length > 0
      ? rawParam.split('/')
      : [];

  if (segments.length !== 1 && segments.length !== 2) {
    return null;
  }

  const decoded: string[] = [];
  for (const seg of segments) {
    let part: string;
    try {
      part = decodeURIComponent(seg);
    } catch {
      return null;
    }
    if (!part || part.includes('..') || part.includes('/') || part.includes('\\')) {
      return null;
    }
    decoded.push(part);
  }

  if (decoded.length === 1) {
    const filename = decoded[0];
    if (!SAFE_BASENAME_IMAGE_REGEX.test(filename)) return null;
    const contentType = safeContentTypeForKey(filename);
    if (!contentType) return null;
    return {key: filename, filename, contentType};
  }

  const [category, filename] = decoded;
  if (!ALLOWED_CATEGORIES.has(category)) return null;

  if (category === 'images' || category === 'dots') {
    const ext = filename.split('.').pop()?.toLowerCase() ?? '';
    if (!IMAGE_EXT_REGEX.test(ext) || !SAFE_BASENAME_IMAGE_REGEX.test(filename)) return null;
  } else if (category === 'audio') {
    if (!SAFE_BASENAME_AUDIO_REGEX.test(filename)) return null;
  } else if (category === 'lyrics') {
    if (!SAFE_BASENAME_LYRICS_REGEX.test(filename)) return null;
  } else {
    return null;
  }

  const key = `${category}/${filename}`;
  const contentType = safeContentTypeForKey(key);
  if (!contentType) return null;
  return {key, filename, contentType};
}

interface ParsedByteRange {
  start: number;
  end: number;
  length: number;
}

function parseSingleByteRange(rangeHeader: string, totalSize: number): ParsedByteRange | 'invalid' {
  if (!Number.isFinite(totalSize) || totalSize <= 0) return 'invalid';
  const match = rangeHeader.trim().match(/^bytes=(\d*)-(\d*)$/i);
  if (!match) return 'invalid';

  const [, startStr, endStr] = match;
  if (startStr === '' && endStr === '') return 'invalid';

  if (startStr === '') {
    // Suffix byte range: bytes=-500
    const suffix = Number(endStr);
    if (!Number.isFinite(suffix) || suffix <= 0) return 'invalid';
    const length = Math.min(suffix, totalSize);
    const start = totalSize - length;
    return {start, end: totalSize - 1, length};
  }

  const start = Number(startStr);
  if (!Number.isFinite(start) || start < 0 || start >= totalSize) return 'invalid';

  const end =
    endStr === '' ? totalSize - 1 : Math.min(Number(endStr), totalSize - 1);
  if (!Number.isFinite(end) || end < start) return 'invalid';

  return {start, end, length: end - start + 1};
}

function buildHeaders(params: {
  filename: string;
  contentType: string;
  size?: number;
  etag?: string;
  contentRange?: string;
}): Headers {
  const headers = new Headers();
  headers.set('Content-Type', params.contentType);
  if (typeof params.size === 'number') {
    headers.set('Content-Length', String(params.size));
  }
  headers.set('Content-Disposition', `inline; filename="${params.filename}"`);
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Accept-Ranges', 'bytes');
  headers.set('Cache-Control', 'public, max-age=31536000, immutable');
  if (params.etag) {
    headers.set('ETag', params.etag);
  }
  if (params.contentRange) {
    headers.set('Content-Range', params.contentRange);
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

  const resolved = resolveValidatedKey(params.path);
  if (!resolved) {
    return new Response('Not Found', {
      status: 404,
      headers: {'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'},
    });
  }

  const {key, filename, contentType} = resolved;
  const rangeHeader = method === 'GET' ? request.headers.get('Range') : null;

  // Handle conditional/Range requests via head() first for exact total size & Range validation
  if (rangeHeader) {
    const meta = await env.UPLOADS.head(key);
    if (!meta) {
      return new Response('Not Found', {
        status: 404,
        headers: {'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'},
      });
    }

    const ifRange = request.headers.get('If-Range');
    const shouldApplyRange = !ifRange || (meta.httpEtag && ifRange === meta.httpEtag);

    if (shouldApplyRange) {
      const parsed = parseSingleByteRange(rangeHeader, meta.size);
      if (parsed === 'invalid') {
        return new Response(null, {
          status: 416,
          headers: buildHeaders({
            filename,
            contentType,
            etag: meta.httpEtag,
            contentRange: `bytes */${meta.size}`,
          }),
        });
      }

      const ranged = await env.UPLOADS.get(key, {
        range: {offset: parsed.start, length: parsed.length},
      });
      if (!ranged) {
        return new Response('Not Found', {
          status: 404,
          headers: {'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'},
        });
      }

      return new Response(ranged.body ?? null, {
        status: 206,
        headers: buildHeaders({
          filename,
          contentType,
          size: parsed.length,
          etag: ranged.httpEtag ?? meta.httpEtag,
          contentRange: `bytes ${parsed.start}-${parsed.end}/${meta.size}`,
        }),
      });
    }
  }

  const object =
    method === 'HEAD' ? await env.UPLOADS.head(key) : await env.UPLOADS.get(key);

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
      headers: buildHeaders({
        filename,
        contentType,
        etag: object.httpEtag,
      }),
    });
  }

  const headers = buildHeaders({
    filename,
    contentType,
    size: object.size,
    etag: object.httpEtag,
  });

  if (method === 'HEAD') {
    return new Response(null, {status: 200, headers});
  }

  return new Response(object.body ?? null, {status: 200, headers});
};
