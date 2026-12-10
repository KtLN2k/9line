/**
 * Session state for the SPA. Phase 2A: no authentication backend yet, so there is never a signed-in user.
 * Phase 2B replaces this with a context backed by GET /api/v1/auth/me.
 */
export interface SessionUser {
  id: string;
  name: string | null;
  email: string;
}

export function useSession(): { user: SessionUser | null; loading: boolean } {
  return { user: null, loading: false };
}
