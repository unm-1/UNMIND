import {auth} from '../lib/firebase';

export interface FanartStorageStats {
  configured: boolean;
  totalFiles: number;
  totalBytes: number;
  quotaMb: number;
  quotaBytes: number;
  accountBudgetBytes: number;
  uploadsBound: boolean;
  uploadsBytes: number | null;
  uploadsFiles: number | null;
  truncated: boolean;
}

export function formatStorageBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

async function getAdminBearerHeader(): Promise<string> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('관리자 로그인이 필요합니다.');
  }
  const token = await user.getIdToken();
  return `Bearer ${token}`;
}

export async function fetchFanartStats(): Promise<FanartStorageStats> {
  const authHeader = await getAdminBearerHeader();
  const res = await fetch('/api/fanart?action=stats', {
    method: 'GET',
    headers: {
      Authorization: authHeader,
      Accept: 'application/json',
    },
  });
  const data = (await res.json().catch(() => ({}))) as Partial<FanartStorageStats> & {
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || `팬아트 저장 용량 조회 실패 (${res.status})`);
  }
  return {
    configured: Boolean(data.configured),
    totalFiles: Number(data.totalFiles ?? 0),
    totalBytes: Number(data.totalBytes ?? 0),
    quotaMb: Number(data.quotaMb ?? 2048),
    quotaBytes: Number(data.quotaBytes ?? 2048 * 1024 * 1024),
    accountBudgetBytes: Number(data.accountBudgetBytes ?? 8 * 1024 * 1024 * 1024),
    uploadsBound: Boolean(data.uploadsBound),
    uploadsBytes: typeof data.uploadsBytes === 'number' ? data.uploadsBytes : null,
    uploadsFiles: typeof data.uploadsFiles === 'number' ? data.uploadsFiles : null,
    truncated: Boolean(data.truncated),
  };
}

export async function reconcileFanartUsage(): Promise<{totalFiles: number; totalBytes: number}> {
  const authHeader = await getAdminBearerHeader();
  const res = await fetch('/api/fanart?action=reconcile', {
    method: 'POST',
    headers: {
      Authorization: authHeader,
      Accept: 'application/json',
    },
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    totalFiles?: number;
    totalBytes?: number;
    error?: string;
  };
  if (!res.ok || !data.ok) {
    throw new Error(data.error || `저장 용량 재계산 실패 (${res.status})`);
  }
  return {
    totalFiles: Number(data.totalFiles ?? 0),
    totalBytes: Number(data.totalBytes ?? 0),
  };
}

export async function fetchFanartImageBlob(
  key: string,
  options?: {download?: boolean; filename?: string}
): Promise<Blob> {
  const authHeader = await getAdminBearerHeader();
  const params = new URLSearchParams({key});
  if (options?.download) params.set('download', '1');
  if (options?.filename) params.set('name', options.filename);
  const res = await fetch(`/api/fanart?${params.toString()}`, {
    method: 'GET',
    headers: {
      Authorization: authHeader,
    },
  });
  if (!res.ok) {
    const errJson = (await res.json().catch(() => ({}))) as {error?: string};
    throw new Error(errJson.error || `이미지를 불러오지 못했습니다 (${res.status})`);
  }
  return res.blob();
}

export async function deleteSingleFanartAttachment(
  letterId: string,
  key: string
): Promise<void> {
  const authHeader = await getAdminBearerHeader();
  const res = await fetch('/api/fanart', {
    method: 'DELETE',
    headers: {
      Authorization: authHeader,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({letterId, key}),
  });
  const data = (await res.json().catch(() => ({}))) as {ok?: boolean; error?: string};
  if (!res.ok || !data.ok) {
    throw new Error(data.error || `첨부 이미지 삭제 실패 (${res.status})`);
  }
}

export async function deleteLettersAndFanart(
  letterIds: string[]
): Promise<{deletedLetters: number; deletedFiles: number}> {
  const authHeader = await getAdminBearerHeader();
  const res = await fetch('/api/fanart', {
    method: 'DELETE',
    headers: {
      Authorization: authHeader,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({letterIds}),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    deletedLetters?: number;
    deletedFiles?: number;
    error?: string;
  };
  if (!res.ok || !data.ok) {
    throw new Error(data.error || `쪽지 및 첨부 이미지 삭제 실패 (${res.status})`);
  }
  return {
    deletedLetters: Number(data.deletedLetters ?? 0),
    deletedFiles: Number(data.deletedFiles ?? 0),
  };
}

export interface CopiedPublicFanartResult {
  key: string;
  url: string;
  size: number;
  contentType: string;
  originalName: string;
}

export async function copyFanartToPublicStorage(
  key: string,
  consentConfirmed: boolean,
  name?: string
): Promise<CopiedPublicFanartResult> {
  if (!consentConfirmed) {
    throw new Error('공개 게시 동의를 받은 팬아트임을 먼저 확인해 주세요.');
  }
  const authHeader = await getAdminBearerHeader();
  const res = await fetch('/api/fanart?action=copy_to_public', {
    method: 'POST',
    headers: {
      Authorization: authHeader,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({key, consentConfirmed: true, name}),
  });
  const data = (await res.json().catch(() => ({}))) as Partial<CopiedPublicFanartResult> & {
    ok?: boolean;
    error?: string;
  };
  if (!res.ok || !data.ok || !data.url) {
    throw new Error(data.error || `공개 저장소 복사 실패 (${res.status})`);
  }
  return {
    key: String(data.key ?? ''),
    url: String(data.url),
    size: Number(data.size ?? 0),
    contentType: String(data.contentType ?? 'image/jpeg'),
    originalName: String(data.originalName ?? name ?? ''),
  };
}
