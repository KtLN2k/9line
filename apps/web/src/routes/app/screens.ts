import { useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router';

/**
 * How the owner app moves on a phone, like a native app:
 * - Tabs (the bottom bar) switch with a crossfade.
 * - Going deeper (a row in "my business", the "more" sheet) pushes a screen in from the
 *   left; going back slides it in from the right. Hebrew reads right to left, so "forward"
 *   is leftward, like iOS and Android in RTL.
 */
export const TABS = ['/app', '/app/calendar', '/app/customers', '/app/business'];

const MY_BUSINESS_CHILDREN = [
  '/app/page',
  '/app/services',
  '/app/products',
  '/app/availability',
  '/app/team',
  '/app/settings',
  '/app/integrations',
];

export function isTab(pathname: string) {
  return TABS.includes(pathname);
}

export function depth(pathname: string) {
  return isTab(pathname) ? 0 : 1;
}

/** Where the back button goes when there is no in-app history to return to. */
export function parentOf(pathname: string) {
  return MY_BUSINESS_CHILDREN.includes(pathname) ? '/app/business' : '/app';
}

export type ScreenMotion = 'forward' | 'back' | 'tab' | 'none';

/**
 * The motion for the screen being shown. Decided during render (not in an effect), so the
 * new screen's very first frame already has the right animation; a ref keeps it stable
 * across re-renders of the same screen.
 */
export function useScreenMotion(): ScreenMotion {
  const { pathname } = useLocation();
  const type = useNavigationType();
  const last = useRef<{ path: string; motion: ScreenMotion }>({ path: pathname, motion: 'none' });
  if (last.current.path !== pathname) {
    const from = last.current.path;
    const motion: ScreenMotion =
      isTab(from) && isTab(pathname)
        ? 'tab'
        : type === 'POP' || depth(pathname) < depth(from)
          ? 'back'
          : 'forward';
    last.current = { path: pathname, motion };
  }
  return last.current.motion;
}

const TITLES: Record<string, string> = {};
/** Remember each screen's title as it is shown, so the back button can name where it goes. */
export function rememberTitle(pathname: string, title: string) {
  if (title) TITLES[pathname] = title;
}
export function titleOf(pathname: string) {
  return TITLES[pathname];
}

/**
 * The in-app screen stack, following the browser: a push adds, a back pops, a replace swaps
 * the top. The back button returns to the screen below when there is one in this app, or
 * goes up to the parent when the owner arrived straight from a link.
 */
export function useBackTarget(): { to: string; inHistory: boolean } {
  const { pathname } = useLocation();
  const type = useNavigationType();
  const stack = useRef<string[]>([pathname]);
  const s = stack.current;
  if (s[s.length - 1] !== pathname) {
    if (type === 'POP' && s[s.length - 2] === pathname) s.pop();
    else if (type === 'REPLACE') s[s.length - 1] = pathname;
    else s.push(pathname);
  }
  const below = s[s.length - 2];
  return below?.startsWith('/app')
    ? { to: below, inHistory: true }
    : { to: parentOf(pathname), inHistory: false };
}
