import { Loader2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import { useSession } from '../lib/session';

export function FullPageSpinner() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-paper" role="status" aria-live="polite">
      <Loader2 className="size-7 animate-spin text-muted" aria-hidden />
      <span className="sr-only">טוען…</span>
    </div>
  );
}

/** Client-side gate for signed-in screens. The API enforces the same rules server-side. */
export function RequireAuth({ children, admin = false }: { children: ReactNode; admin?: boolean }) {
  const { user, loading } = useSession();
  const loc = useLocation();
  if (loading) return <FullPageSpinner />;
  if (!user) return <Navigate replace to={`/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} />;
  if (admin && !user.isSuperAdmin) return <Navigate replace to="/app" />;
  return <>{children}</>;
}
