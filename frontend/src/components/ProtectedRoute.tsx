import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '@/context/auth-context';
import { Spinner } from '@/components/ui/spinner';

/** Refus par défaut : sans session valide, redirection vers la connexion. */
export function ProtectedRoute() {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-[var(--bg)] text-sm text-[var(--text-2)]" role="status">
        <span className="logo-mark" aria-hidden="true"><i /><i /><i /><i /></span>
        <Spinner size="lg" />
        <span>Restauration de votre session…</span>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/connexion" state={{ from: location.pathname }} replace />;
  }

  return <Outlet />;
}
