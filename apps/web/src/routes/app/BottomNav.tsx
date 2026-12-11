import { he } from '@9line/shared/i18n';
import { Ellipsis, type LucideIcon } from 'lucide-react';
import { type CSSProperties, useEffect, useRef } from 'react';
import { Link } from 'react-router';

export interface BottomNavItem {
  to: string;
  label: string;
  Icon: LucideIcon;
  /** Other paths that light up this tab (e.g. the screens inside "my business"). */
  match?: string[];
}

function isActive(item: BottomNavItem, pathname: string) {
  if (item.to === '/app') return pathname === '/app';
  return pathname === item.to || pathname.startsWith(`${item.to}/`) || !!item.match?.includes(pathname);
}

/**
 * Phones: a floating, rounded tab bar. One dark pill sits behind the current tab and slides to
 * the tab you tap. While the "more" sheet is open, the pill waits on "more".
 * The page reserves room for the bar through --app-bottom-inset (see index.css), so nothing
 * scrolls out of reach behind it.
 */
export function BottomNav({
  items,
  pathname,
  moreActive,
  moreOpen,
  unread,
  onMore,
}: {
  items: BottomNavItem[];
  pathname: string;
  moreActive: boolean;
  moreOpen: boolean;
  unread: number;
  onMore: () => void;
}) {
  const routeIndex = items.findIndex((i) => isActive(i, pathname));
  const moreIndex = items.length;
  const index = moreOpen ? moreIndex : routeIndex >= 0 ? routeIndex : moreActive ? moreIndex : -1;
  // The stretch plays when the pill moves, not when the screen first opens.
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
  }, []);
  const style = { '--i': Math.max(index, 0), '--n': items.length + 1 } as CSSProperties;

  return (
    <nav aria-label={he.a11y.appNav} className="app-chrome bottom-nav md:hidden">
      <div className="bottom-nav-bar" style={style}>
        <span aria-hidden className="bottom-nav-indicator" data-hidden={index < 0 || undefined}>
          <span key={index} className="bottom-nav-blob" data-anim={mounted.current || undefined} />
        </span>
        {items.map((item, i) => {
          const active = i === routeIndex;
          return (
            <Link
              key={item.to}
              to={item.to}
              aria-current={active ? 'page' : undefined}
              data-on={i === index || undefined}
              className="bottom-nav-item"
            >
              <item.Icon className="bottom-nav-icon" strokeWidth={i === index ? 2.2 : 1.9} aria-hidden />
              <span className="bottom-nav-label">{item.label}</span>
            </Link>
          );
        })}
        <button
          type="button"
          aria-haspopup="dialog"
          aria-expanded={moreOpen}
          onClick={onMore}
          data-on={index === moreIndex || undefined}
          className="bottom-nav-item"
        >
          <span className="relative">
            <Ellipsis className="bottom-nav-icon" strokeWidth={index === moreIndex ? 2.2 : 1.9} aria-hidden />
            {unread > 0 && <span aria-hidden className="bottom-nav-dot" />}
          </span>
          <span className="bottom-nav-label">{he.app.nav.more}</span>
          {unread > 0 && <span className="sr-only">({unread} התראות חדשות)</span>}
        </button>
      </div>
    </nav>
  );
}
