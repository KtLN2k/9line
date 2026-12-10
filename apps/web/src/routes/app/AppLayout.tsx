import { he } from '@9line/shared/i18n';
import {
  Bell,
  CalendarDays,
  Clock,
  Ellipsis,
  ExternalLink,
  FileText,
  House,
  ListChecks,
  LogOut,
  type LucideIcon,
  Plug,
  Scissors,
  Settings,
  Store,
  Users,
  UsersRound,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { InstallApp } from '../../components/InstallApp';
import { Dialog, ErrorState, Logo, SkipLink } from '../../components/ui';
import { api } from '../../lib/api';
import { useInstall } from '../../lib/pwa';
import { setCurrentBusiness, useCurrentBusiness, useSession } from '../../lib/session';
import { FullPageSpinner } from '../RequireAuth';
import { BusinessProvider, useBusinessLoader } from './BusinessContext';
import { MY_BUSINESS_PATHS } from './MyBusiness';

export interface AppNavItem {
  to: string;
  label: string;
  Icon: LucideIcon;
}

const n = he.app.nav;
export const APP_NAV: AppNavItem[] = [
  { to: '/app', label: n.overview, Icon: House },
  { to: '/app/calendar', label: n.calendar, Icon: CalendarDays },
  { to: '/app/bookings', label: n.bookings, Icon: ListChecks },
  { to: '/app/customers', label: n.customers, Icon: Users },
  { to: '/app/services', label: n.services, Icon: Scissors },
  { to: '/app/availability', label: n.availability, Icon: Clock },
  { to: '/app/team', label: n.team, Icon: UsersRound },
  { to: '/app/page', label: n.page, Icon: FileText },
  { to: '/app/notifications', label: n.notifications, Icon: Bell },
  { to: '/app/integrations', label: n.integrations, Icon: Plug },
  { to: '/app/settings', label: n.settings, Icon: Settings },
];
/**
 * Mobile bottom bar: home, calendar, customers, "my business" (a hub for page, services, hours,
 * team, settings and calendar sync) and "more" (a sheet with the rest).
 */
const byPath = (to: string) => APP_NAV.find((i) => i.to === to) as AppNavItem;
const PRIMARY_MOBILE: (AppNavItem & { match?: string[] })[] = [
  byPath('/app'),
  byPath('/app/calendar'),
  byPath('/app/customers'),
  { to: '/app/business', label: n.myBusiness, Icon: Store, match: MY_BUSINESS_PATHS },
];
const MORE_MOBILE = ['/app/bookings', '/app/notifications', '/app/integrations', '/app/settings'].map(byPath);

function SideLink({ to, label, Icon, badge = 0 }: AppNavItem & { badge?: number }) {
  return (
    <NavLink
      to={to}
      end={to === '/app'}
      title={label}
      className={({ isActive }) =>
        `press relative flex min-h-11 items-center justify-center gap-3 rounded-[var(--radius-control)] px-3 text-[15px] transition-colors duration-[var(--duration-fast)] lg:justify-start ${
          isActive ? 'bg-ink font-bold text-white' : 'font-medium text-ink/75 hover:bg-paper hover:text-ink'
        }`
      }
    >
      {({ isActive }) => (
        <>
          <Icon
            className={`size-5 shrink-0 ${isActive ? 'text-accent-bright' : ''}`}
            strokeWidth={1.9}
            aria-hidden
          />
          <span className="sr-only lg:not-sr-only">{label}</span>
          {badge > 0 && (
            <span className="absolute top-1.5 end-1.5 flex min-w-5 items-center justify-center rounded-full bg-accent px-1 text-[11px] font-black text-on-accent lg:static lg:ms-auto">
              {badge > 99 ? '99+' : badge}
              <span className="sr-only"> חדשות</span>
            </span>
          )}
        </>
      )}
    </NavLink>
  );
}

/** Polls the unread count while the dashboard is open (no push channel yet). */
function useUnread(businessId: string | null) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!businessId) return;
    let alive = true;
    const load = () =>
      api<{ unread: number }>(`/biz/${businessId}/notifications`)
        .then((r) => alive && setN(r.unread))
        .catch(() => {});
    load();
    const t = setInterval(load, 60_000);
    const onFocus = () => load();
    window.addEventListener('focus', onFocus);
    window.addEventListener('9line:notifications-read', onFocus);
    return () => {
      alive = false;
      clearInterval(t);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('9line:notifications-read', onFocus);
    };
  }, [businessId]);
  return n;
}

export function AppLayout() {
  const session = useSession();
  const current = useCurrentBusiness();
  const { data: bundle, error, reload } = useBusinessLoader(current?.id ?? null);
  const unread = useUnread(current?.id ?? null);
  if (session.loading) return <FullPageSpinner />;
  if (!current) return <Navigate replace to="/onboarding" />;
  if (!bundle) {
    if (error)
      return (
        <div className="flex min-h-dvh items-center justify-center bg-paper p-6">
          <ErrorState message={error.message} onRetry={reload} offline={error.code === 'OFFLINE'} />
        </div>
      );
    return <FullPageSpinner />;
  }
  return (
    <BusinessProvider value={{ bundle, reload }}>
      <Shell unread={unread} />
    </BusinessProvider>
  );
}

function Shell({ unread }: { unread: number }) {
  const [moreOpen, setMoreOpen] = useState(false);
  const install = useInstall();
  const { pathname } = useLocation();
  const moreActive = MORE_MOBILE.some((i) => i.to === pathname) && !MY_BUSINESS_PATHS.includes(pathname);
  const session = useSession();
  const navigate = useNavigate();
  const current = useCurrentBusiness();
  const biz = current as NonNullable<typeof current>;
  async function logout() {
    await session.logout();
    navigate('/', { replace: true });
  }
  const pageHref = `/b/${biz.slug}${biz.status === 'published' ? '' : '?preview=1'}`;
  return (
    <div className="min-h-dvh bg-paper md:flex">
      <SkipLink />

      {/* Sidebar on the start (right) side: icon rail 768–1023, full ≥1024 */}
      <aside className="sticky top-0 hidden h-dvh shrink-0 flex-col border-e border-line bg-white md:flex md:w-20 lg:w-64">
        <Link
          to="/"
          aria-label={he.a11y.homeLink}
          className="flex h-18 items-center justify-center lg:justify-start lg:px-6"
        >
          <Logo className="h-8 w-auto" />
        </Link>
        <BusinessSwitcher />
        <nav aria-label={he.a11y.appNav} className="flex flex-1 flex-col gap-1 overflow-y-auto px-3 py-2">
          {APP_NAV.map((item) => (
            <SideLink key={item.to} {...item} badge={item.to === '/app/notifications' ? unread : 0} />
          ))}
        </nav>
        <div className="flex flex-col gap-1 border-t border-line p-3">
          <a
            href={pageHref}
            target="_blank"
            rel="noopener"
            title={he.app.overview.viewPage}
            className="flex min-h-11 items-center justify-center gap-3 rounded-[var(--radius-control)] px-3 text-[14px] font-medium text-ink/75 hover:bg-paper hover:text-ink lg:justify-start"
          >
            <ExternalLink className="size-5 shrink-0" aria-hidden />
            <span className="sr-only lg:not-sr-only">{he.app.overview.viewPage}</span>
          </a>
          <button
            type="button"
            onClick={() => void logout()}
            title="התנתקות"
            className="flex min-h-11 items-center justify-center gap-3 rounded-[var(--radius-control)] px-3 text-[14px] font-medium text-ink/75 hover:bg-paper hover:text-ink lg:justify-start"
          >
            <LogOut className="icon-dir size-5 shrink-0" aria-hidden />
            <span className="sr-only lg:not-sr-only">התנתקות</span>
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-line bg-white/95 px-4 backdrop-blur-sm md:hidden">
          <Link to="/" aria-label={he.a11y.homeLink}>
            <Logo className="h-7 w-auto" />
          </Link>
          <span className="min-w-0 flex-1 truncate px-3 text-center text-[14px] font-bold">{biz.name}</span>
          <Link
            to="/app/notifications"
            aria-label={unread > 0 ? `${n.notifications} (${unread} חדשות)` : n.notifications}
            className="press relative -me-2 flex size-11 items-center justify-center rounded-full hover:bg-paper"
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
        </header>
        <main
          id="main"
          className="mx-auto w-full max-w-[1400px] flex-1 px-4 pt-5 pb-36 sm:px-6 md:pb-10 lg:px-10 lg:pt-8"
        >
          <SetupBanner />
          <Outlet />
        </main>
      </div>

      {/* Mobile bottom navigation, safe-area aware */}
      <nav
        aria-label={he.a11y.appNav}
        className="pb-safe fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-white md:hidden"
      >
        {PRIMARY_MOBILE.map(({ to, label, Icon, match }) => {
          const active =
            to === '/app'
              ? pathname === '/app'
              : pathname === to || pathname.startsWith(`${to}/`) || !!match?.includes(pathname);
          return (
            <Link
              key={to}
              to={to}
              aria-current={active ? 'page' : undefined}
              className={`press flex min-h-14 flex-col items-center justify-center gap-0.5 text-[12px] ${
                active ? 'font-bold text-ink' : 'font-medium text-muted'
              }`}
            >
              <span
                className={`flex h-7 w-12 items-center justify-center rounded-full transition-colors duration-[var(--duration-fast)] ${active ? 'bg-ink text-accent-bright' : ''}`}
              >
                <Icon className="size-5" aria-hidden />
              </span>
              {label}
            </Link>
          );
        })}
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => setMoreOpen(true)}
          className={`press flex min-h-14 flex-col items-center justify-center gap-0.5 text-[12px] ${moreActive ? 'font-bold text-ink' : 'font-medium text-muted'}`}
        >
          <span
            className={`relative flex h-7 w-12 items-center justify-center rounded-full transition-colors duration-[var(--duration-fast)] ${moreActive ? 'bg-ink text-accent-bright' : ''}`}
          >
            <Ellipsis className="size-5" aria-hidden />
            {unread > 0 && (
              <span
                aria-hidden
                className="absolute top-0 end-2 size-2.5 rounded-full bg-accent ring-2 ring-white"
              />
            )}
          </span>
          {n.more}
          {unread > 0 && <span className="sr-only">({unread} התראות חדשות)</span>}
        </button>
      </nav>

      <Dialog open={moreOpen} onClose={() => setMoreOpen(false)} title={n.more} variant="sheet">
        <ul>
          {MORE_MOBILE.map(({ to, label, Icon }) => (
            <li key={to}>
              <NavLink
                to={to}
                onClick={() => setMoreOpen(false)}
                className="flex min-h-13 items-center gap-3 border-b border-line text-[17px] font-medium"
              >
                <Icon className="size-5" aria-hidden />
                {label}
                {to === '/app/notifications' && unread > 0 && (
                  <span className="ms-auto rounded-full bg-accent px-2 text-[13px] font-black">{unread}</span>
                )}
              </NavLink>
            </li>
          ))}
          <li>
            <a
              href={pageHref}
              target="_blank"
              rel="noopener"
              className="flex min-h-13 items-center gap-3 border-b border-line text-[17px] font-medium"
            >
              <ExternalLink className="size-5" aria-hidden />
              {he.app.overview.viewPage}
            </a>
          </li>
          <li>
            <button
              type="button"
              onClick={() => void logout()}
              className="flex min-h-13 w-full items-center gap-3 text-[17px] font-medium"
            >
              <LogOut className="icon-dir size-5" aria-hidden />
              התנתקות
            </button>
          </li>
        </ul>
        {install.kind !== 'installed' && (
          <section aria-labelledby="install-title" className="mt-4 rounded-xl bg-paper p-4">
            <h3 id="install-title" className="mb-2 text-[16px] font-extrabold">
              {he.pwa.installTitle}
            </h3>
            <InstallApp compact />
          </section>
        )}
      </Dialog>
    </div>
  );
}

function BusinessSwitcher() {
  const { businesses } = useSession();
  const current = useCurrentBusiness();
  if (!current) return null;
  if (businesses.length < 2)
    return (
      <p className="hidden truncate px-6 pb-2 text-[14px] font-bold text-muted lg:block" title={current.name}>
        {current.name}
      </p>
    );
  return (
    <div className="hidden px-4 pb-2 lg:block">
      <label htmlFor="biz-switch" className="sr-only">
        העסק הנוכחי
      </label>
      <select
        id="biz-switch"
        value={current.id}
        onChange={(e) => {
          setCurrentBusiness(e.target.value);
          window.location.assign('/app');
        }}
        className="min-h-10 w-full rounded-lg border border-line bg-white px-2 text-[14px] font-bold"
      >
        {businesses.map((b) => (
          <option key={b.id} value={b.id}>
            {b.name}
          </option>
        ))}
      </select>
    </div>
  );
}

function SetupBanner() {
  const current = useCurrentBusiness();
  if (!current || current.status === 'published') return null;
  if (current.status === 'suspended')
    return (
      <p
        role="alert"
        className="mb-5 rounded-xl border border-danger/30 bg-white p-3 text-[14px] font-medium text-danger"
      >
        העסק הושעה על ידי צוות 9line ואינו מוצג ללקוחות. לפרטים צרו קשר.
      </p>
    );
  return (
    <div
      role="note"
      className="mb-5 flex flex-wrap items-center gap-3 rounded-xl bg-ink p-3 text-white sm:p-4"
    >
      <span className="flex-1 text-[15px] font-medium">{he.app.overview.unpublished}</span>
      <Link
        to="/onboarding"
        className="rounded-lg bg-accent px-4 py-2 text-[14px] font-bold text-on-accent hover:bg-accent-hover"
      >
        {he.app.overview.finishSetup}
      </Link>
    </div>
  );
}
