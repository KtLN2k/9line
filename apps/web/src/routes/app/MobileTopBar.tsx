import { he } from '@9line/shared/i18n';
import { Bell } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { Logo } from '../../components/ui';
import { ChevronBack } from '../../components/ui/DirIcons';
import { isTab, rememberTitle, titleOf, useBackTarget } from './screens';

/**
 * The phone's top bar, as in a native app.
 * - Tabs: the business's avatar (opens "more"), the logo, notifications.
 * - Deeper screens: a back button (pointing right, as in RTL) that names where it goes,
 *   and notifications.
 * - The screen's large title moves into the bar once it scrolls out of view, and the bar
 *   gets its divider only when the content is scrolled under it.
 */
export function MobileTopBar({
  unread,
  businessName,
  onMore,
  moreOpen,
}: {
  unread: number;
  businessName: string;
  /** Opens the sheet with the rest of the app (bookings, settings, sign out...). */
  onMore: () => void;
  moreOpen: boolean;
}) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const tab = isTab(pathname);
  const [title, setTitle] = useState('');
  const [collapsed, setCollapsed] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const back = useBackTarget();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Follow the screen's h1: it may appear only after its data loads.
  useEffect(() => {
    setTitle('');
    setCollapsed(false);
    const main = document.getElementById('main');
    if (!main) return;
    let io: IntersectionObserver | null = null;
    let watched: Element | null = null;
    const attach = () => {
      // A previous screen's observer can still fire once after the next screen is in the DOM.
      if (window.location.pathname !== pathname) return;
      const h1 = main.querySelector('h1');
      if (!h1 || h1 === watched) return;
      watched = h1;
      const text = h1.textContent?.trim() ?? '';
      setTitle(text);
      rememberTitle(pathname, text);
      io?.disconnect();
      io = new IntersectionObserver(([e]) => setCollapsed(!e?.isIntersecting), {
        rootMargin: '-56px 0px 0px 0px',
      });
      io.observe(h1);
    };
    attach();
    const mo = new MutationObserver(attach);
    mo.observe(main, { childList: true, subtree: true });
    return () => {
      mo.disconnect();
      io?.disconnect();
    };
  }, [pathname]);

  const backLabel =
    titleOf(back.to) ?? (back.to === '/app/business' ? he.app.nav.myBusiness : he.app.nav.overview);
  function goBack() {
    if (back.inHistory) navigate(-1);
    else navigate(back.to);
  }

  return (
    <header
      className="app-chrome mobile-topbar sticky top-0 z-20 border-b bg-paper/92 backdrop-blur-xl backdrop-saturate-150 md:hidden"
      data-scrolled={scrolled || undefined}
    >
      <div className="relative flex h-14 items-center justify-between gap-2 px-2">
        {tab ? (
          <button
            type="button"
            onClick={onMore}
            aria-haspopup="dialog"
            aria-expanded={moreOpen}
            aria-label={he.app.nav.more}
            className="press flex h-11 items-center gap-2 rounded-full ps-1 pe-1"
          >
            <span
              aria-hidden
              className="flex size-10 items-center justify-center rounded-full bg-gradient-to-br from-[#7b7ff3] to-accent text-[17px] font-extrabold text-white shadow-[0_6px_14px_-6px_rgb(76_81_230/0.7)]"
            >
              {[...businessName.trim()][0] ?? '9'}
            </span>
          </button>
        ) : (
          <button
            type="button"
            onClick={goBack}
            aria-label={`${he.a11y.back}: ${backLabel}`}
            className="press flex h-11 max-w-[40%] items-center gap-0.5 rounded-full ps-1 pe-3 text-[16px] font-medium text-accent-ink active:bg-ink/5"
          >
            <ChevronBack className="size-6 shrink-0" strokeWidth={2.25} aria-hidden />
            <span className="truncate">{backLabel}</span>
          </button>
        )}
        <span
          aria-hidden={!collapsed ? true : undefined}
          className="topbar-title pointer-events-none absolute inset-x-[28%] truncate text-center text-[16px] font-bold"
        >
          <span className="topbar-title-text" data-shown={collapsed || undefined}>
            {title}
          </span>
        </span>
        {tab && (
          <Link
            to="/"
            aria-label={he.a11y.homeLink}
            className="topbar-logo press absolute start-1/2 flex h-11 -translate-x-1/2 items-center rtl:translate-x-1/2"
            data-hidden={collapsed || undefined}
          >
            <Logo className="h-7 w-auto" />
          </Link>
        )}
        <Link
          to="/app/notifications"
          aria-label={unread > 0 ? `${he.app.nav.notifications} (${unread} חדשות)` : he.app.nav.notifications}
          className="press relative flex size-11 items-center justify-center rounded-full bg-white shadow-card active:bg-accent-soft"
        >
          <Bell className="size-5" aria-hidden />
          {unread > 0 && (
            <span
              aria-hidden
              className="absolute top-1.5 end-1.5 flex min-w-4.5 items-center justify-center rounded-full bg-accent px-1 text-[10px] leading-4.5 font-black text-on-accent ring-2 ring-white"
            >
              {unread > 9 ? '9+' : unread}
            </span>
          )}
        </Link>
      </div>
    </header>
  );
}
