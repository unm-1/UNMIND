import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {doc, getDoc} from 'firebase/firestore';
import {auth, db, formatSafeErrorMessage, googleProvider} from '../lib/firebase';

export interface AdminAuthSession {
  authReady: boolean;
  user: User | null;
  isAdmin: boolean;
  checkingAdmin: boolean;
  adminCheckError?: string;
}

/**
 * Verifies whether the signed-in Google account has a verified email
 * AND has an explicit UID record in `/admins/{uid}`.
 * Non-admin accounts never receive admin privileges even if signed in.
 */
export async function verifyAdminUidRecord(user: User | null): Promise<{
  isAdmin: boolean;
  error?: string;
}> {
  if (!user) return {isAdmin: false};
  if (!user.emailVerified) {
    return {
      isAdmin: false,
      error: '이메일 인증이 완료된 Google 계정만 관리자 권한을 확인할 수 있습니다.',
    };
  }
  try {
    const adminDoc = await getDoc(doc(db, 'admins', user.uid));
    return {
      isAdmin: adminDoc.exists() && adminDoc.data()?.role === 'admin',
    };
  } catch (error) {
    return {
      isAdmin: false,
      error: formatSafeErrorMessage(
        error,
        '관리자 UID 권한 확인 중 오류가 발생했습니다.'
      ),
    };
  }
}

export async function signInAdminWithGoogle(): Promise<User> {
  const credential = await signInWithPopup(auth, googleProvider);
  return credential.user;
}

export async function signOutAdmin(): Promise<void> {
  await signOut(auth);
}

export function subscribeAdminSession(
  onChange: (session: AdminAuthSession) => void
): () => void {
  let active = true;

  onChange({
    authReady: false,
    user: auth.currentUser,
    isAdmin: false,
    checkingAdmin: Boolean(auth.currentUser),
  });

  const unsubscribe = onAuthStateChanged(auth, async (user) => {
    if (!active) return;
    if (!user) {
      onChange({
        authReady: true,
        user: null,
        isAdmin: false,
        checkingAdmin: false,
      });
      return;
    }

    onChange({
      authReady: true,
      user,
      isAdmin: false,
      checkingAdmin: true,
    });

    const result = await verifyAdminUidRecord(user);
    if (!active) return;

    onChange({
      authReady: true,
      user,
      isAdmin: result.isAdmin,
      checkingAdmin: false,
      adminCheckError: result.error,
    });
  });

  return () => {
    active = false;
    unsubscribe();
  };
}
