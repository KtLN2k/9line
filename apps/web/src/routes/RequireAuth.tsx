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
  const { user, loading, unavailable, refresh } = useSession();
  const loc = useLocation();
  if (loading) return <FullPageSpinner />;
  if (!user && unavailable)
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-paper p-6 text-center">
        <p role="alert">לא הצלחנו לבדוק את החיבור לחשבון. אפשר לנסות שוב בעוד רגע.</p>
        <button
          type="button"
          className="min-h-11 rounded-full bg-accent px-6 font-bold text-on-accent"
          onClick={() => void refresh()}
        >
          ניסיון חוזר
        </button>
      </main>
    );
  if (!user) return <Navigate replace to={`/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} />;
  if (admin && !user.isSuperAdmin) return <Navigate replace to="/app" />;
  return <>{children}</>;
}
