import {auth} from '../lib/firebase';

export const ALLOWED_UPLOAD_IMAGE_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
]);

export const MAX_UPLOAD_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

export interface UploadedImageItem {
  key: string;
  filename: string;
  url: string;
  size: number;
  contentType: string;
  originalName: string;
  uploadedAt: string;
}

export interface UploadedImageListResult {
  items: UploadedImageItem[];
  truncated: boolean;
  cursor: string | null;
}

const PREVIEW_NOT_READY_MESSAGE =
  '현재 환경에서는 R2 업로드 서버(/api/uploads)가 연결되어 있지 않습니다. 배포된 사이트(https://unmind.pages.dev)에서 R2 바인딩(UPLOADS) 설정 후 이용해 주세요.';

async function getAdminIdToken(): Promise<string> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('관리자 로그인 후 이용할 수 있습니다.');
  }
  return user.getIdToken();
}

async function parseJsonOrThrow<T>(response: Response, fallbackError: string): Promise<T> {
  const contentType = (response.headers.get('Content-Type') ?? '').toLowerCase();
  if (!contentType.includes('application/json')) {
    throw new Error(PREVIEW_NOT_READY_MESSAGE);
  }
  const payload = (await response.json()) as T & {ok?: boolean; error?: string};
  if (!response.ok || payload.ok === false) {
    throw new Error(payload.error || fallbackError);
  }
  return payload;
}

export async function uploadImageToR2(
  file: File,
  options?: {hint?: string}
): Promise<UploadedImageItem> {
  if (!file || file.size <= 0) {
    throw new Error('빈 파일은 업로드할 수 없습니다.');
  }
  if (file.size > MAX_UPLOAD_IMAGE_BYTES) {
    throw new Error('이미지는 최대 5MB까지 업로드할 수 있습니다.');
  }
  const mime = (file.type || '').toLowerCase();
  if (mime && !ALLOWED_UPLOAD_IMAGE_TYPES.has(mime)) {
    throw new Error('PNG, JPG, GIF, WebP 이미지만 업로드할 수 있습니다.');
  }

  const idToken = await getAdminIdToken();
  const formData = new FormData();
  formData.append('file', file);
  if (options?.hint) {
    formData.append('hint', options.hint);
  }

  let response: Response;
  try {
    response = await fetch('/api/uploads', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${idToken}`,
      },
      body: formData,
    });
  } catch {
    throw new Error('업로드 서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.');
  }

  const payload = await parseJsonOrThrow<UploadedImageItem>(
    response,
    '이미지 업로드에 실패했습니다.'
  );
  if (!payload.url || !payload.key) {
    throw new Error('업로드 응답 형식이 올바르지 않습니다.');
  }
  return payload;
}

export async function listUploadedImages(options?: {
  limit?: number;
  cursor?: string | null;
}): Promise<UploadedImageListResult> {
  const idToken = await getAdminIdToken();
  const params = new URLSearchParams();
  if (options?.limit) params.set('limit', String(options.limit));
  if (options?.cursor) params.set('cursor', options.cursor);
  const query = params.toString();

  let response: Response;
  try {
    response = await fetch(`/api/uploads${query ? `?${query}` : ''}`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${idToken}`,
      },
    });
  } catch {
    throw new Error('이미지 목록을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.');
  }

  const payload = await parseJsonOrThrow<{
    items?: UploadedImageItem[];
    truncated?: boolean;
    cursor?: string | null;
  }>(response, '이미지 목록을 불러오지 못했습니다.');

  return {
    items: Array.isArray(payload.items) ? payload.items : [],
    truncated: Boolean(payload.truncated),
    cursor: payload.cursor ?? null,
  };
}

export async function deleteUploadedImage(key: string): Promise<void> {
  const cleanKey = key.trim();
  if (!cleanKey) {
    throw new Error('삭제할 파일명이 비어 있습니다.');
  }
  const idToken = await getAdminIdToken();

  let response: Response;
  try {
    response = await fetch(`/api/uploads?key=${encodeURIComponent(cleanKey)}`, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${idToken}`,
      },
    });
  } catch {
    throw new Error('이미지 삭제 요청에 실패했습니다. 잠시 후 다시 시도해 주세요.');
  }

  await parseJsonOrThrow<{deleted?: string}>(response, '이미지 삭제에 실패했습니다.');
}

export function formatUploadBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 1024) return `${Math.max(0, Math.round(bytes))} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
