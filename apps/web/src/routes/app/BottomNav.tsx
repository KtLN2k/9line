import { he } from '@9line/shared/i18n';
import { type LucideIcon, Plus } from 'lucide-react';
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
 * Phones: a floating, rounded tab bar with four tabs and a raised "add booking" button in the
 * middle. A soft pill sits behind the current tab and slides to the tab you tap.
 * The page reserves room for the bar through --app-bottom-inset (see index.css), so nothing
 * scrolls out of reach behind it.
 */
export function BottomNav({
  items,
  pathname,
  onAdd,
}: {
  /** Exactly four tabs: two on each side of the add button. */
  items: BottomNavItem[];
  pathname: string;
  onAdd: () => void;
}) {
  const active = items.findIndex((i) => isActive(i, pathname));
  // Grid columns: tab, tab, add, tab, tab.
  const column = active < 0 ? 0 : active < 2 ? active : active + 1;
  // The stretch plays when the pill moves, not when the screen first opens.
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
  }, []);
  const style = { '--i': column, '--n': 5 } as CSSProperties;

  const tab = (item: BottomNavItem, i: number) => (
    <Link
      key={item.to}
      to={item.to}
      aria-current={i === active ? 'page' : undefined}
      data-on={i === active || undefined}
      className="bottom-nav-item"
    >
      <item.Icon className="bottom-nav-icon" strokeWidth={i === active ? 2.25 : 1.9} aria-hidden />
      <span className="bottom-nav-label">{item.label}</span>
    </Link>
  );

  return (
    <nav aria-label={he.a11y.appNav} className="app-chrome bottom-nav md:hidden">
      <div className="bottom-nav-bar" style={style}>
        <span aria-hidden className="bottom-nav-indicator" data-hidden={active < 0 || undefined}>
          <span key={column} className="bottom-nav-blob" data-anim={mounted.current || undefined} />
        </span>
        {items.slice(0, 2).map((item, i) => tab(item, i))}
        <div className="bottom-nav-add-slot">
          <button type="button" onClick={onAdd} className="bottom-nav-add" aria-haspopup="dialog">
            <Plus className="size-7" strokeWidth={2.5} aria-hidden />
            <span className="sr-only">{he.app.overview.addBooking}</span>
          </button>
        </div>
        {items.slice(2, 4).map((item, i) => tab(item, i + 2))}
      </div>
    </nav>
  );
}
