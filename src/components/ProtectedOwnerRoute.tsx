import { Navigate, useLocation } from 'react-router-dom';
import type { ReactNode } from 'react';
import { useAuth } from '@/context/AuthContext';

/**
 * UI-level guard for Owner-only routes (/write, /edit/:id, /insights, /settings).
 * Server-side data security is independently enforced by Firestore & Storage Security Rules.
 */
export function ProtectedOwnerRoute({ children }: { children: ReactNode }) {
  const { isOwner, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="page-content" style={{ textAlign: 'center', paddingTop: 140 }}>
        <p style={{ color: 'var(--ink-on-dark-muted)' }}>Checking session…</p>
      </div>
    );
  }

  if (!isOwner) {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  }

  return <>{children}</>;
}
