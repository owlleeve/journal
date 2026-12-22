import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, Lock } from 'lucide-react';
import { Layout } from '@/components/Layout';
import { useAuth } from '@/context/AuthContext';
import { isFirebaseConfigured } from '@/lib/firebase';

export function LoginPage() {
  const { isOwner, isLoading, authError, clearAuthError, signInWithGoogle, signInWithEmail } =
    useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo = (location.state as { from?: string } | null)?.from || '/archive';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!isLoading && isOwner) {
    return <Navigate to={redirectTo} replace />;
  }

  const handleEmailSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) return;
    setSubmitting(true);
    const ok = await signInWithEmail(email, password);
    setSubmitting(false);
    if (ok) navigate(redirectTo, { replace: true });
  };

  const handleGoogleLogin = async () => {
    setSubmitting(true);
    const ok = await signInWithGoogle();
    setSubmitting(false);
    if (ok) navigate(redirectTo, { replace: true });
  };

  return (
    <Layout hideFooter tone="navy">
      <div className="archive-atmosphere">
        <div className="archive-atmosphere__grain" aria-hidden="true" />

        <main className="login-page archive-stage">
          <section className="login-panel">
            <img
              src="/owlleeve-logo.png"
              alt="Owlleeve"
              width={56}
              height={56}
              className="login-panel__owl"
            />

            <h1 className="serif-title login-panel__title">Owner Access</h1>
            <p className="login-panel__subtitle">
              Sign in with Olivia&apos;s verified Firebase account to write, manage private entries,
              and update journal settings.
            </p>

            {!isFirebaseConfigured && (
              <div className="login-alert">
                Firebase environment variables are not set yet. Add them in <code>.env.local</code>.
              </div>
            )}

            {authError && <div className="login-alert">{authError}</div>}

            <button
              type="button"
              className="btn btn--primary login-google-btn"
              onClick={() => void handleGoogleLogin()}
              disabled={submitting || !isFirebaseConfigured}
            >
              Continue with Google
            </button>

            <div className="login-divider">
              <span>or sign in with email</span>
            </div>

            <form onSubmit={(e) => void handleEmailSubmit(e)} className="login-form">
              <label className="field">
                <span className="field__label field__label--dark">Email</span>
                <input
                  type="email"
                  className="input input--dark login-input"
                  placeholder="olivia@example.com"
                  value={email}
                  onChange={(e) => {
                    clearAuthError();
                    setEmail(e.target.value);
                  }}
                  autoComplete="email"
                  required
                />
              </label>

              <label className="field">
                <span className="field__label field__label--dark">Password</span>
                <input
                  type="password"
                  className="input input--dark login-input"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => {
                    clearAuthError();
                    setPassword(e.target.value);
                  }}
                  autoComplete="current-password"
                  required
                />
              </label>

              <button
                type="submit"
                className="btn btn--glass login-submit-btn"
                disabled={submitting || !isFirebaseConfigured}
              >
                <Lock size={15} />
                {submitting ? 'Verifying…' : 'Sign in as Owner'}
              </button>
            </form>

            <p className="login-footnote">Public registration is disabled. Owner UID is enforced.</p>

            <div className="login-back-wrap">
              <Link to="/" className="entry-back-link" style={{ fontSize: '0.84rem' }}>
                <ArrowLeft size={14} /> Back to Home
              </Link>
            </div>
          </section>
        </main>
      </div>
    </Layout>
  );
}
