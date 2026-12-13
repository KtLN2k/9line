import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router';
import { api } from './api';
import { currentSessionToken, isNativeApp, storeSessionToken } from './native';
import { preparePushLogout } from './push';

export interface SessionUser {
  id: string;
  name: string | null;
  email: string;
  emailVerified: boolean;
  isSuperAdmin: boolean;
}

export interface SessionBusiness {
  id: string;
  name: string;
  slug: string;
  status: 'draft' | 'published' | 'suspended' | 'closed';
  role: 'business_owner' | 'staff';
  onboardingStep: number;
}

interface SessionState {
  user: SessionUser | null;
  businesses: SessionBusiness[];
  emailConfigured: boolean;
  loading: boolean;
  unavailable?: boolean;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
}

const SessionContext = createContext<SessionState | null>(null);

interface MeResponse {
  user: SessionUser | null;
  businesses: SessionBusiness[];
  emailConfigured?: boolean;
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{
    user: SessionUser | null;
    businesses: SessionBusiness[];
    emailConfigured: boolean;
    loading: boolean;
    unavailable?: boolean;
  }>({
    user: null,
    businesses: [],
    emailConfigured: false,
    loading: true,
  });

  const refresh = useCallback(async () => {
    const token = currentSessionToken();
    try {
      const me = await api<MeResponse>('/auth/me');
      // A response from a previous session must not replace a newer native sign-in or sign-out.
      if (isNativeApp() && token !== currentSessionToken()) return;
      // The app's stored token was revoked or expired: forget it.
      if (!me.user) await storeSessionToken(null);
      setState({
        user: me.user,
        businesses: me.businesses,
        emailConfigured: Boolean(me.emailConfigured),
        loading: false,
      });
    } catch {
      if (token === currentSessionToken()) setState((s) => ({ ...s, loading: false, unavailable: true }));
    }
  }, []);

  const logout = useCallback(async () => {
    const pushToken = await preparePushLogout().catch(() => null);
    await api('/auth/logout', { method: 'POST', json: pushToken ? { pushToken } : undefined }).catch(
      () => {},
    );
    await storeSessionToken(null);
    setState({ user: null, businesses: [], emailConfigured: false, loading: false });
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const value = useMemo(() => ({ ...state, refresh, logout }), [state, refresh, logout]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionState {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession outside SessionProvider');
  return ctx;
}

const CURRENT_KEY = '9line.business';

/**
 * The business a link names (`?business=`), as a notification for one of several businesses
 * opens the owner's home or the bookings of that business.
 */
export function linkedBusiness(pathname: string, search: string): string | null {
  return pathname === '/app' || pathname === '/app/' || pathname === '/app/bookings'
    ? new URLSearchParams(search).get('business')
    : null;
}

/** The business the owner is working on (first one unless they switched). */
export function useCurrentBusiness(): SessionBusiness | null {
  const { businesses } = useSession();
  const { pathname, search } = useLocation();
  const linked = linkedBusiness(pathname, search);
  const stored = typeof localStorage !== 'undefined' ? localStorage.getItem(CURRENT_KEY) : null;
  return (
    businesses.find((b) => b.id === linked) ??
    businesses.find((b) => b.id === stored) ??
    businesses[0] ??
    null
  );
}

export function setCurrentBusiness(id: string) {
  localStorage.setItem(CURRENT_KEY, id);
}
