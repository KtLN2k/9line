import { he } from '@9line/shared/i18n';
import type { LucideIcon } from 'lucide-react';
import { type CSSProperties, type MouseEvent, type Ref, useEffect, useRef } from 'react';
import { Link } from 'react-router';

export interface BottomNavItem {
  label: string;
  Icon: LucideIcon;
  /** A screen in the app (router link). */
  to?: string;
  /** A plain link, e.g. a section of the page ("/#faq"). */
  href?: string;
  /** Runs on tap; with `to`/`href` it may call preventDefault, otherwise the item is a button. */
  onClick?: (e: MouseEvent<HTMLElement>) => void;
  /** Other paths that light up this tab (e.g. the screens inside "my business"). */
  match?: string[];
  /** The item opens a sheet or menu. */
  popup?: boolean;
  /** For a popup item: whether its sheet is open now. */
  expanded?: boolean;
  /** Receives the item's element, e.g. to give focus back after a sheet closes. */
  ref?: Ref<HTMLElement>;
}

/** The raised round button in the middle of the bar. */
export interface BottomNavCenter {
  label: string;
  Icon: LucideIcon;
  onClick?: () => void;
  to?: string;
  /** Show the label under the button (otherwise it is read out only). */
  caption?: boolean;
  popup?: boolean;
  /** What a screen reader hears, when more than the visible label (it must start with the label). */
  srLabel?: string;
  /** Extra attributes for tests and demos. */
  data?: Record<string, string>;
}

/** Which tab matches the current screen, or -1. */
export function activeTab(items: BottomNavItem[], pathname: string) {
  return items.findIndex((item) => {
    if (!item.to) return false;
    if (item.to === '/app' || item.to === '/') return pathname === item.to;
    return pathname === item.to || pathname.startsWith(`${item.to}/`) || !!item.match?.includes(pathname);
  });
}

/**
 * Phones: a floating, rounded tab bar. Four tabs, with an optional raised round button in the
 * middle. A soft pill sits behind the current tab and slides to the tab you tap.
 * The page reserves room for the bar through --app-bottom-inset (see index.css), so nothing
 * scrolls out of reach behind it. Hidden from 768px up, where each page has its own layout.
 */
export function BottomNav({
  items,
  active,
  center,
  label = he.a11y.appNav,
}: {
  /** Four tabs: two on each side of the centre button when there is one. */
  items: BottomNavItem[];
  /** Index into items, or -1 for none. */
  active: number;
  center?: BottomNavCenter;
  label?: string;
}) {
  const half = Math.ceil(items.length / 2);
  const n = items.length + (center ? 1 : 0);
  // Grid column of the active tab, skipping the centre slot.
  const column = active < 0 ? 0 : center && active >= half ? active + 1 : active;
  // The stretch plays when the pill moves, not when the screen first opens.
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
  }, []);
  const style = { '--i': column, '--n': n } as CSSProperties;

  const tab = (item: BottomNavItem, i: number) => {
    const on = i === active;
    const common = {
      'aria-current': on ? ('page' as const) : undefined,
      'data-on': on || undefined,
      className: 'bottom-nav-item',
    };
    const body = (
      <>
        <item.Icon className="bottom-nav-icon" strokeWidth={on ? 2.25 : 1.9} aria-hidden />
        <span className="bottom-nav-label">{item.label}</span>
      </>
    );
    if (item.to)
      return (
        <Link
          key={item.label}
          to={item.to}
          onClick={item.onClick}
          ref={item.ref as Ref<HTMLAnchorElement>}
          {...common}
        >
          {body}
        </Link>
      );
    if (item.href)
      return (
        <a
          key={item.label}
          href={item.href}
          onClick={item.onClick}
          ref={item.ref as Ref<HTMLAnchorElement>}
          {...common}
        >
          {body}
        </a>
      );
    return (
      <button
        key={item.label}
        type="button"
        onClick={item.onClick}
        aria-haspopup={item.popup ? 'dialog' : undefined}
        aria-expanded={item.popup ? !!item.expanded : undefined}
        ref={item.ref as Ref<HTMLButtonElement>}
        {...common}
      >
        {body}
      </button>
    );
  };

  const centerButton = center && (
    <div className="bottom-nav-add-slot" data-caption={center.caption || undefined}>
      {center.to ? (
        <Link to={center.to} className="bottom-nav-add" {...center.data}>
          <center.Icon className="size-7" strokeWidth={2.25} aria-hidden />
          <span className="sr-only">{center.srLabel ?? center.label}</span>
        </Link>
      ) : (
        <button
          type="button"
          onClick={center.onClick}
          className="bottom-nav-add"
          aria-haspopup={center.popup ? 'dialog' : undefined}
          {...center.data}
        >
          <center.Icon className="size-7" strokeWidth={2.25} aria-hidden />
          <span className="sr-only">{center.srLabel ?? center.label}</span>
        </button>
      )}
      {center.caption && (
        <span aria-hidden className="bottom-nav-caption">
          {center.label}
        </span>
      )}
    </div>
  );

  return (
    <nav aria-label={label} className="app-chrome bottom-nav md:hidden">
      <div className="bottom-nav-bar" style={style}>
        <span aria-hidden className="bottom-nav-indicator" data-hidden={active < 0 || undefined}>
          <span key={column} className="bottom-nav-blob" data-anim={mounted.current || undefined} />
        </span>
        {items.slice(0, center ? half : items.length).map((item, i) => tab(item, i))}
        {centerButton}
        {center && items.slice(half).map((item, i) => tab(item, i + half))}
      </div>
    </nav>
  );
}

/** In-flow room at the end of a page for the floating bar, so the last line scrolls clear of it. */
export function BottomNavSpacer({ className = '' }: { className?: string }) {
  return <div aria-hidden className={`bottom-nav-spacer md:hidden ${className}`} />;
}
