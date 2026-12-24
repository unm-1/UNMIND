import {auth} from '../lib/firebase';

export type MediaCategory = 'images' | 'dots' | 'audio' | 'lyrics';

export const ALLOWED_UPLOAD_IMAGE_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
]);

export const MAX_UPLOAD_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_UPLOAD_AUDIO_BYTES = 20 * 1024 * 1024; // 20 MB
export const MAX_UPLOAD_LYRICS_BYTES = 1 * 1024 * 1024; // 1 MB

export const MEDIA_CATEGORY_META: Record<
  MediaCategory,
  {
    label: string;
    shortLabel: string;
    accept: string;
    maxBytes: number;
    maxLabel: string;
    formatsLabel: string;
    folderHint: string;
  }
> = {
  images: {
    label: '일반 이미지',
    shortLabel: '이미지',
    accept: 'image/png,image/jpeg,image/gif,image/webp',
    maxBytes: MAX_UPLOAD_IMAGE_BYTES,
    maxLabel: '5MB',
    formatsLabel: 'PNG · JPG · GIF · WebP',
    folderHint: 'uploads/images/',
  },
  dots: {
    label: '도트 · 카페 장식',
    shortLabel: '도트·장식',
    accept: 'image/png,image/jpeg,image/gif,image/webp',
    maxBytes: MAX_UPLOAD_IMAGE_BYTES,
    maxLabel: '5MB',
    formatsLabel: 'PNG · JPG · GIF · WebP',
    folderHint: 'uploads/dots/',
  },
  audio: {
    label: 'OST 음악',
    shortLabel: 'OST 음악',
    accept: 'audio/mpeg,.mp3',
    maxBytes: MAX_UPLOAD_AUDIO_BYTES,
    maxLabel: '20MB',
    formatsLabel: 'MP3',
    folderHint: 'uploads/audio/',
  },
  lyrics: {
    label: 'LRC 가사 파일',
    shortLabel: 'LRC 가사',
    accept: '.lrc,text/plain',
    maxBytes: MAX_UPLOAD_LYRICS_BYTES,
    maxLabel: '1MB',
    formatsLabel: 'LRC (UTF-8)',
    folderHint: 'uploads/lyrics/',
  },
};

export interface UploadedImageItem {
  key: string;
  filename: string;
  url: string;
  size: number;
  contentType: string;
  originalName: string;
  uploadedAt: string;
  category: MediaCategory;
  isLegacy?: boolean;
}

export type UploadedMediaItem = UploadedImageItem;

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

function validateClientFile(file: File, category: MediaCategory): void {
  if (!file || file.size <= 0) {
    throw new Error('빈 파일은 업로드할 수 없습니다.');
  }
  const meta = MEDIA_CATEGORY_META[category];
  if (file.size > meta.maxBytes) {
    throw new Error(`${meta.label}은(는) 최대 ${meta.maxLabel}까지 업로드할 수 있습니다.`);
  }

  const lowerName = (file.name || '').toLowerCase();
  const mime = (file.type || '').toLowerCase();

  if (category === 'images' || category === 'dots') {
    if (mime && !ALLOWED_UPLOAD_IMAGE_TYPES.has(mime)) {
      throw new Error('PNG, JPG, GIF, WebP 이미지만 업로드할 수 있습니다.');
    }
    if (!mime && !/\.(png|jpe?g|gif|webp)$/.test(lowerName)) {
      throw new Error('PNG, JPG, GIF, WebP 이미지만 업로드할 수 있습니다.');
    }
  } else if (category === 'audio') {
    if (!lowerName.endsWith('.mp3')) {
      throw new Error('MP3 음악 파일(.mp3)만 업로드할 수 있습니다.');
    }
  } else if (category === 'lyrics') {
    if (!lowerName.endsWith('.lrc')) {
      throw new Error('LRC 가사 파일(.lrc)만 업로드할 수 있습니다.');
    }
  }
}

function normalizeItem(raw: Partial<UploadedImageItem>): UploadedImageItem {
  const key = String(raw.key ?? '');
  const parts = key.split('/');
  const derivedCat: MediaCategory =
    raw.category === 'dots' || raw.category === 'audio' || raw.category === 'lyrics' || raw.category === 'images'
      ? raw.category
      : parts.length === 2 &&
          (parts[0] === 'dots' || parts[0] === 'audio' || parts[0] === 'lyrics' || parts[0] === 'images')
        ? (parts[0] as MediaCategory)
        : 'images';
  return {
    key,
    filename: String(raw.filename ?? (parts.length === 2 ? parts[1] : key)),
    url: String(raw.url ?? ''),
    size: Number(raw.size ?? 0),
    contentType: String(raw.contentType ?? ''),
    originalName: String(raw.originalName ?? ''),
    uploadedAt: String(raw.uploadedAt ?? ''),
    category: derivedCat,
    isLegacy: Boolean(raw.isLegacy ?? parts.length === 1),
  };
}

export async function uploadMediaToR2(
  file: File,
  options?: {category?: MediaCategory; hint?: string}
): Promise<UploadedMediaItem> {
  const category: MediaCategory = options?.category ?? 'images';
  validateClientFile(file, category);

  const idToken = await getAdminIdToken();
  const formData = new FormData();
  formData.append('file', file);
  formData.append('category', category);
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

  const payload = await parseJsonOrThrow<UploadedMediaItem>(
    response,
    '파일 업로드에 실패했습니다.'
  );
  if (!payload.url || !payload.key) {
    throw new Error('업로드 응답 형식이 올바르지 않습니다.');
  }
  return normalizeItem(payload);
}

export async function uploadImageToR2(
  file: File,
  options?: {hint?: string; category?: 'images' | 'dots'}
): Promise<UploadedImageItem> {
  return uploadMediaToR2(file, {
    category: options?.category ?? 'images',
    hint: options?.hint,
  });
}

export async function listUploadedMedia(options?: {
  category?: MediaCategory | 'all';
  limit?: number;
  cursor?: string | null;
}): Promise<UploadedImageListResult> {
  const idToken = await getAdminIdToken();
  const params = new URLSearchParams();
  if (options?.category && options.category !== 'all') {
    params.set('category', options.category);
  }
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
    throw new Error('미디어 목록을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.');
  }

  const payload = await parseJsonOrThrow<{
    items?: Partial<UploadedImageItem>[];
    truncated?: boolean;
    cursor?: string | null;
  }>(response, '미디어 목록을 불러오지 못했습니다.');

  return {
    items: Array.isArray(payload.items) ? payload.items.map(normalizeItem) : [],
    truncated: Boolean(payload.truncated),
    cursor: payload.cursor ?? null,
  };
}

export async function listUploadedImages(options?: {
  limit?: number;
  cursor?: string | null;
}): Promise<UploadedImageListResult> {
  return listUploadedMedia({category: 'images', limit: options?.limit, cursor: options?.cursor});
}

export async function deleteUploadedMedia(key: string): Promise<void> {
  const cleanKey = key.trim();
  if (!cleanKey) {
    throw new Error('삭제할 파일 경로가 비어 있습니다.');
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
    throw new Error('파일 삭제 요청에 실패했습니다. 잠시 후 다시 시도해 주세요.');
  }

  await parseJsonOrThrow<{deleted?: string}>(response, '파일 삭제에 실패했습니다.');
}

export const deleteUploadedImage = deleteUploadedMedia;

export async function fetchLrcText(url: string): Promise<string> {
  let response: Response;
  try {
    response = await fetch(url, {method: 'GET', cache: 'no-cache'});
  } catch {
    throw new Error('LRC 가사 파일을 불러오지 못했습니다.');
  }
  if (!response.ok) {
    throw new Error('LRC 가사 파일을 찾을 수 없습니다.');
  }
  const buffer = await response.arrayBuffer();
  return new TextDecoder('utf-8').decode(buffer).replace(/^\uFEFF/, '');
}

export function formatUploadBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 1024) return `${Math.max(0, Math.round(bytes))} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
