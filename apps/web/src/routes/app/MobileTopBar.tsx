import { he } from '@9line/shared/i18n';
import { Bell } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { Logo } from '../../components/ui';
import { ChevronBack } from '../../components/ui/DirIcons';
import { isTab, rememberTitle, titleOf, useBackTarget } from './screens';

/**
 * The phone's top bar, as in a native app.
 * - Tabs: logo, business name, notifications.
 * - Deeper screens: a back button (pointing right, as in RTL) that names where it goes,
 *   and notifications.
 * - The screen's large title moves into the bar once it scrolls out of view, and the bar
 *   gets its divider only when the content is scrolled under it.
 */
export function MobileTopBar({ unread, businessName }: { unread: number; businessName: string }) {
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
      className="app-chrome mobile-topbar sticky top-0 z-20 border-b bg-white/95 backdrop-blur-xl backdrop-saturate-150 md:hidden"
      data-scrolled={scrolled || undefined}
    >
      <div className="relative flex h-14 items-center justify-between gap-2 px-2">
        {tab ? (
          <Link to="/" aria-label={he.a11y.homeLink} className="press flex h-11 items-center px-2">
            <Logo className="h-7 w-auto" />
          </Link>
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
          aria-hidden={!collapsed && !tab ? true : undefined}
          className="topbar-title pointer-events-none absolute inset-x-[30%] truncate text-center text-[16px] font-bold"
        >
          {tab && !collapsed ? (
            <span className="text-[14px]">{businessName}</span>
          ) : (
            <span className="topbar-title-text" data-shown={collapsed || undefined}>
              {title}
            </span>
          )}
        </span>
        <Link
          to="/app/notifications"
          aria-label={unread > 0 ? `${he.app.nav.notifications} (${unread} חדשות)` : he.app.nav.notifications}
          className="press relative flex size-11 items-center justify-center rounded-full active:bg-ink/5"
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
