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
  browserLocalPersistence,
  getRedirectResult,
  onAuthStateChanged,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import { auth, googleProvider, isFirebaseConfigured, requireAuth } from '@/lib/firebase';
import { isOwnerUid } from '@/lib/owners';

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

const denied = 'This account does not have owner access to this journal. Try the other account.';

function formatAuthError(err: unknown, fallbackMessage: string): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code ?? '')
      : '';
  const rawMessage = err instanceof Error ? err.message : fallbackMessage;

  switch (code) {
    case 'auth/unauthorized-domain':
      return `[${code}] Domain "${window.location.hostname}" is not listed in Firebase Authorized Domains. Add "${window.location.hostname}" in Firebase Console → Authentication → Settings → Authorized domains.`;
    case 'auth/operation-not-allowed':
      return `[${code}] This sign-in provider is disabled in Firebase Console. Enable it in Authentication → Sign-in method.`;
    case 'auth/popup-closed-by-user':
      return `[${code}] Google sign-in popup was closed before completing login.`;
    case 'auth/cancelled-popup-request':
      return `[${code}] Another sign-in popup is already open.`;
    case 'auth/popup-blocked':
      return `[${code}] Browser blocked the Google sign-in popup. Allow popups or retry via redirect.`;
    case 'auth/account-exists-with-different-credential':
      return `[${code}] An account already exists with this email using a different sign-in method.`;
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Check your email and journal password. Use the password for this specific account.';
    case 'auth/invalid-email':
      return `[${code}] Please enter a valid email address.`;
    case 'auth/too-many-requests':
      return `[${code}] Too many failed login attempts. Please wait a moment and try again.`;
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
    let mounted = true;
    let redirectSettled = false;
    let authStateSettled = false;

    const finishLoadingIfReady = () => {
      if (mounted && redirectSettled && authStateSettled) {
        setIsLoading(false);
      }
    };

    void setPersistence(authInstance, browserLocalPersistence).catch(() => {
      // Ignore persistence errors in restricted mobile/private browsing modes
    });

    // Wait for both redirect return and initial auth observer before clearing loading state.
    void getRedirectResult(authInstance)
      .catch((err) => {
        if (mounted) {
          setAuthError(formatAuthError(err, 'Unable to sign in with Google.'));
        }
      })
      .finally(() => {
        redirectSettled = true;
        finishLoadingIfReady();
      });

    const unsubscribe = onAuthStateChanged(authInstance, async (firebaseUser) => {
      if (!mounted) return;
      setUser(null);
      if (firebaseUser) {
        setIsLoading(true);
        const allowed = await isOwnerUid(firebaseUser.uid, authInstance.app.options.projectId)
          .catch(() => false);
        if (!mounted || authInstance.currentUser !== firebaseUser) return;
        if (allowed) {
          setUser(firebaseUser);
          setAuthError(null);
        } else {
          setAuthError(denied);
          await firebaseSignOut(authInstance);
        }
      }
      authStateSettled = true;
      finishLoadingIfReady();
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  const signInWithGoogle = useCallback(async (): Promise<boolean> => {
    setAuthError(null);
    try {
      const authInstance = requireAuth();
      await signInWithPopup(authInstance, googleProvider);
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
          setAuthError(formatAuthError(redirectErr, 'Unable to sign in with Google.'));
          return false;
        }
      }

      setAuthError(formatAuthError(err, 'Unable to sign in with Google.'));
      return false;
    }
  }, []);

  const signInWithEmail = useCallback(async (email: string, password: string): Promise<boolean> => {
    setAuthError(null);
    try {
      const authInstance = requireAuth();
      await signInWithEmailAndPassword(authInstance, email.trim(), password);
      return true;
    } catch (err) {
      setAuthError(formatAuthError(err, 'Unable to sign in with email.'));
      return false;
    }
  }, []);

  const signOut = useCallback(async () => {
    if (!auth) return;
    await firebaseSignOut(auth);
    setUser(null);
  }, []);

  const isOwner = user !== null;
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
