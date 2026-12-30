import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import { auth, googleProvider, isFirebaseConfigured, OWNER_UID, requireAuth } from '@/lib/firebase';

export type UserRole = 'owner' | 'guest';

interface AuthContextValue {
  user: User | null;
  role: UserRole;
  isOwner: boolean;
  isLoading: boolean;
  authError: string | null;
  clearAuthError: () => void;
  signInWithGoogle: () => Promise<boolean>;
  signInWithEmail: (email: string, password: string) => Promise<boolean>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function isAuthorizedOwner(user: User | null): boolean {
  if (!user || !OWNER_UID) return false;
  return user.uid === OWNER_UID;
}

function formatGoogleAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code ?? '')
      : '';
  const rawMessage = err instanceof Error ? err.message : 'Unable to sign in with Google.';

  switch (code) {
    case 'auth/unauthorized-domain':
      return `[${code}] Domain "${window.location.hostname}" is not listed in Firebase Authorized Domains. Open http://localhost:3000 or add "${window.location.hostname}" in Firebase Console → Authentication → Settings → Authorized domains.`;
    case 'auth/operation-not-allowed':
      return `[${code}] Google Sign-In provider is disabled in Firebase Console. Enable it in Authentication → Sign-in method → Google.`;
    case 'auth/popup-closed-by-user':
      return `[${code}] Google sign-in popup was closed before completing login.`;
    case 'auth/cancelled-popup-request':
      return `[${code}] Another sign-in popup is already open.`;
    case 'auth/popup-blocked':
      return `[${code}] Browser blocked the Google sign-in popup. Allow popups or retry via redirect.`;
    case 'auth/account-exists-with-different-credential':
      return `[${code}] An account already exists with this email using a different sign-in method.`;
    case 'auth/network-request-failed':
      return `[${code}] Network error while contacting Firebase Authentication.`;
    default:
      return code ? `[${code}] ${rawMessage}` : rawMessage;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(isFirebaseConfigured);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    if (!isFirebaseConfigured || !auth) {
      setIsLoading(false);
      return;
    }

    const authInstance = auth;

    // Handle redirect return if Google Sign-In fell back to signInWithRedirect
    void getRedirectResult(authInstance)
      .then(async (redirectResult) => {
        if (redirectResult?.user && !isAuthorizedOwner(redirectResult.user)) {
          await firebaseSignOut(authInstance);
          setUser(null);
          setAuthError(
            'This Google account does not match the configured owner UID. Access denied.'
          );
        }
      })
      .catch((err) => {
        setAuthError(formatGoogleAuthError(err));
      });

    const unsubscribe = onAuthStateChanged(authInstance, async (firebaseUser) => {
      if (firebaseUser) {
        if (isAuthorizedOwner(firebaseUser)) {
          setUser(firebaseUser);
          setAuthError(null);
        } else {
          // Reject any account that is not the verified Owner UID
          await firebaseSignOut(authInstance);
          setUser(null);
          setAuthError(
            'This account is not authorized as the journal owner. Only Olivia can sign in.'
          );
        }
      } else {
        setUser(null);
      }
      setIsLoading(false);
    });

    return () => unsubscribe();
  }, []);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  const signInWithGoogle = useCallback(async (): Promise<boolean> => {
    setAuthError(null);
    if (!OWNER_UID) {
      setAuthError('VITE_OWNER_UID is not configured in environment variables.');
      return false;
    }
    try {
      const authInstance = requireAuth();
      const result = await signInWithPopup(authInstance, googleProvider);
      if (!isAuthorizedOwner(result.user)) {
        await firebaseSignOut(authInstance);
        setAuthError(
          'This Google account does not match the configured owner UID. Access denied.'
        );
        return false;
      }
      return true;
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code ?? '')
          : '';

      // Automatically fall back to redirect when popup is blocked or unsupported
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment'
      ) {
        try {
          const authInstance = requireAuth();
          await signInWithRedirect(authInstance, googleProvider);
          return false;
        } catch (redirectErr) {
          setAuthError(formatGoogleAuthError(redirectErr));
          return false;
        }
      }

      setAuthError(formatGoogleAuthError(err));
      return false;
    }
  }, []);

  const signInWithEmail = useCallback(async (email: string, password: string): Promise<boolean> => {
    setAuthError(null);
    if (!OWNER_UID) {
      setAuthError('VITE_OWNER_UID is not configured in environment variables.');
      return false;
    }
    try {
      const authInstance = requireAuth();
      const result = await signInWithEmailAndPassword(authInstance, email.trim(), password);
      if (!isAuthorizedOwner(result.user)) {
        await firebaseSignOut(authInstance);
        setAuthError('This account is not authorized as the journal owner.');
        return false;
      }
      return true;
    } catch (err) {
      const code = err && typeof err === 'object' && 'code' in err ? err.code : '';
      if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
        setAuthError('Check your email and journal password. To set a new password, sign in with Google and open Settings → Email login.');
      } else {
        setAuthError(err instanceof Error ? err.message : 'Unable to sign in with email.');
      }
      return false;
    }
  }, []);

  const signOut = useCallback(async () => {
    if (!auth) return;
    await firebaseSignOut(auth);
    setUser(null);
  }, []);

  const isOwner = isAuthorizedOwner(user);
  const role: UserRole = isOwner ? 'owner' : 'guest';

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      role,
      isOwner,
      isLoading,
      authError,
      clearAuthError,
      signInWithGoogle,
      signInWithEmail,
      signOut,
    }),
    [user, role, isOwner, isLoading, authError, clearAuthError, signInWithGoogle, signInWithEmail, signOut]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
