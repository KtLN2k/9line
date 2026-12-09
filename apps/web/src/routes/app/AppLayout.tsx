import { he } from '@9line/shared/i18n';
import {
  CalendarDays,
  CalendarRange,
  Clock,
  Ellipsis,
  FileText,
  Home,
  type LucideIcon,
  Scissors,
  Settings,
  Users,
  UsersRound,
  X,
} from 'lucide-react';
import { useRef } from 'react';
import { Link, NavLink, Outlet } from 'react-router';
import { Logo } from '../../components/ui';

export interface AppNavItem {
  to: string;
  label: string;
  Icon: LucideIcon;
}

const n = he.app.nav;
export const APP_NAV: AppNavItem[] = [
  { to: '/app', label: n.today, Icon: Home },
  { to: '/app/calendar', label: n.calendar, Icon: CalendarDays },
  { to: '/app/bookings', label: n.bookings, Icon: CalendarRange },
  { to: '/app/customers', label: n.customers, Icon: Users },
  { to: '/app/services', label: n.services, Icon: Scissors },
  { to: '/app/team', label: n.team, Icon: UsersRound },
  { to: '/app/availability', label: n.availability, Icon: Clock },
  { to: '/app/page', label: n.page, Icon: FileText },
  { to: '/app/settings', label: n.settings, Icon: Settings },
];
/** Mobile bottom bar: 4 primary destinations + "more". */
const PRIMARY_MOBILE = APP_NAV.slice(0, 4);
const MORE_MOBILE = APP_NAV.slice(4);

export function AppLayout() {
  const more = useRef<HTMLDialogElement>(null);
  return (
    <div className="min-h-dvh bg-cloud md:flex">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:start-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-ink focus:px-4 focus:py-3 focus:text-white"
      >
        {he.a11y.skipToContent}
      </a>

      {/* Sidebar on the start (right) side: icon rail 768–1023, full ≥1024 */}
      <aside className="on-dark sticky top-0 hidden h-dvh shrink-0 flex-col bg-ink text-white md:flex md:w-20 lg:w-60">
        <Link
          to="/"
          aria-label={he.a11y.homeLink}
          className="flex h-16 items-center justify-center lg:justify-start lg:px-5"
        >
          <Logo tone="dark" className="h-10 w-auto" />
        </Link>
        <nav aria-label={he.a11y.appNav} className="flex flex-col gap-1 p-3">
          {APP_NAV.map(({ to, label, Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/app'}
              title={label}
              className={({ isActive }) =>
                `flex min-h-11 items-center justify-center gap-3 rounded-lg px-3 text-[15px] font-medium lg:justify-start ${
                  isActive ? 'bg-white/12 text-white' : 'text-white/75 hover:bg-white/8 hover:text-white'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <Icon className={`size-5 shrink-0 ${isActive ? 'text-accent' : ''}`} aria-hidden />
                  <span className="sr-only lg:not-sr-only">{label}</span>
                </>
              )}
            </NavLink>
          ))}
        </nav>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-line bg-white px-4 md:hidden">
          <Link to="/" aria-label={he.a11y.homeLink}>
            <Logo className="h-10 w-auto" />
          </Link>
        </header>
        <main id="main" className="flex-1 px-4 pt-4 pb-28 sm:px-6 md:pb-10 lg:px-10 lg:pt-8">
          <Outlet />
        </main>
      </div>

      {/* Mobile bottom navigation, safe-area aware */}
      <nav
        aria-label={he.a11y.appNav}
        className="pb-safe fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-white pt-1 md:hidden"
      >
        {PRIMARY_MOBILE.map(({ to, label, Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/app'}
            className={({ isActive }) =>
              `flex min-h-13 flex-col items-center justify-center gap-0.5 text-[12px] font-medium ${
                isActive ? 'text-ink' : 'text-muted'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <span className={`rounded-full px-3 py-0.5 ${isActive ? 'bg-accent' : ''}`}>
                  <Icon className="size-5" aria-hidden />
                </span>
                {label}
              </>
            )}
          </NavLink>
        ))}
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => more.current?.showModal()}
          className="flex min-h-13 flex-col items-center justify-center gap-0.5 text-[12px] font-medium text-muted"
        >
          <span className="px-3 py-0.5">
            <Ellipsis className="size-5" aria-hidden />
          </span>
          {n.more}
        </button>
      </nav>

      <dialog
        ref={more}
        aria-label={n.more}
        className="m-0 mt-auto w-full max-w-none rounded-t-2xl bg-white p-0"
      >
        <div className="pb-safe p-4">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-lg font-bold">{n.more}</h2>
            <button
              type="button"
              aria-label={he.a11y.closeMenu}
              className="inline-flex size-11 items-center justify-center rounded-md"
              onClick={() => more.current?.close()}
            >
              <X className="size-6" aria-hidden />
            </button>
          </div>
          <ul>
            {MORE_MOBILE.map(({ to, label, Icon }) => (
              <li key={to}>
                <NavLink
                  to={to}
                  onClick={() => more.current?.close()}
                  className="flex min-h-12 items-center gap-3 border-b border-line text-[17px]"
                >
                  <Icon className="size-5" aria-hidden />
                  {label}
                </NavLink>
              </li>
            ))}
          </ul>
        </div>
      </dialog>
    </div>
  );
}
