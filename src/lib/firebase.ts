import {initializeApp} from 'firebase/app';
import {browserLocalPersistence, getAuth, GoogleAuthProvider, setPersistence} from 'firebase/auth';
import {doc, getDocFromServer, getFirestore} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

// Maintain signed-in admin session across page refreshes
void setPersistence(auth, browserLocalPersistence).catch(() => {
  // Ignore persistence fallback in restricted browser contexts
});

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({prompt: 'select_account'});

export const FIREBASE_META = {
  projectId: firebaseConfig.projectId,
  databaseId: firebaseConfig.firestoreDatabaseId,
};

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    isAuthenticated: boolean;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerIds?: string[];
  };
}

function scrubSensitiveErrorText(raw: string): string {
  return raw
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[비공개]')
    .replace(/"?(?:userId|uid|email|providerInfo)"?\s*:\s*(?:"[^"]*"|\[[^\]]*\]|null)/gi, '[비공개]')
    .trim();
}

export function formatSafeErrorMessage(
  error: unknown,
  fallback = '작업 처리 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.'
): string {
  let raw = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  raw = raw.trim();
  if (!raw) return fallback;

  if (raw.startsWith('{') && raw.endsWith('}')) {
    try {
      const parsed = JSON.parse(raw) as {error?: unknown};
      if (typeof parsed.error === 'string' && parsed.error.trim()) {
        raw = parsed.error.trim();
      }
    } catch {
      // Fallback to raw scrubbing below
    }
  }

  const lower = raw.toLowerCase();
  if (lower.includes('permission-denied') || lower.includes('missing or insufficient permissions')) {
    return '관리자 권한 또는 데이터베이스 보안 규칙 검증에 실패했습니다.';
  }
  if (lower.includes('unsupported field value') || lower.includes('called with invalid data')) {
    return '저장 데이터 형식에 유효하지 않은 값(undefined 등)이 포함되어 차단되었습니다.';
  }
  if (lower.includes('aborted') || lower.includes('too much contention')) {
    return '동시 저장 충돌이 감지되었습니다. 잠시 후 다시 시도해 주세요.';
  }
  if (lower.includes('failed-precondition')) {
    return '데이터 선행 조건이 맞지 않아 저장할 수 없습니다. 새로고침 후 다시 시도해 주세요.';
  }
  if (lower.includes('client is offline') || lower.includes('unavailable')) {
    return '네트워크 연결이 불안정하거나 오프라인 상태입니다. 연결을 확인해 주세요.';
  }
  if (lower.includes('resource-exhausted') || lower.includes('quota')) {
    return '데이터베이스 요청 한도에 도달했습니다. 잠시 후 다시 시도해 주세요.';
  }
  if (lower.includes('not-found') || lower.includes('no document to update')) {
    return '대상 문서를 찾을 수 없습니다. 화면을 새로고침해 주세요.';
  }

  const scrubbed = scrubSensitiveErrorText(raw);
  if (!scrubbed || scrubbed.startsWith('{')) {
    return fallback;
  }
  return scrubbed.length > 140 ? `${scrubbed.slice(0, 137)}...` : scrubbed;
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const safeMessage = scrubSensitiveErrorText(
    error instanceof Error ? error.message : String(error)
  );
  const errInfo: FirestoreErrorInfo = {
    error: safeMessage,
    authInfo: {
      isAuthenticated: Boolean(auth.currentUser),
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerIds:
        auth.currentUser?.providerData?.map((provider) => provider.providerId).filter(Boolean) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', errInfo.operationType, errInfo.path, safeMessage);
  throw new Error(formatSafeErrorMessage(errInfo.error));
}

export async function testConnection(): Promise<{
  ok: boolean;
  latencyMs: number;
  error?: string;
}> {
  const started = performance.now();
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return {
      ok: true,
      latencyMs: Math.round(performance.now() - started),
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
    return {
      ok: false,
      latencyMs: Math.round(performance.now() - started),
      error: message,
    };
  }
}

void testConnection();
