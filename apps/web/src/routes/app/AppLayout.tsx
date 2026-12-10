import { he } from '@9line/shared/i18n';
import {
  Bell,
  CalendarDays,
  Clock,
  Ellipsis,
  ExternalLink,
  FileText,
  LayoutGrid,
  ListChecks,
  type LucideIcon,
  Scissors,
  Settings,
  Users,
  UsersRound,
} from 'lucide-react';
import { useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router';
import { Dialog, Logo, SkipLink } from '../../components/ui';

export interface AppNavItem {
  to: string;
  label: string;
  Icon: LucideIcon;
}

const n = he.app.nav;
export const APP_NAV: AppNavItem[] = [
  { to: '/app', label: n.overview, Icon: LayoutGrid },
  { to: '/app/calendar', label: n.calendar, Icon: CalendarDays },
  { to: '/app/bookings', label: n.bookings, Icon: ListChecks },
  { to: '/app/customers', label: n.customers, Icon: Users },
  { to: '/app/services', label: n.services, Icon: Scissors },
  { to: '/app/availability', label: n.availability, Icon: Clock },
  { to: '/app/team', label: n.team, Icon: UsersRound },
  { to: '/app/page', label: n.page, Icon: FileText },
  { to: '/app/notifications', label: n.notifications, Icon: Bell },
  { to: '/app/settings', label: n.settings, Icon: Settings },
];
/** Mobile bottom bar: 4 primary destinations + "more". */
const PRIMARY_MOBILE = APP_NAV.slice(0, 4);
const MORE_MOBILE = APP_NAV.slice(4);

function SideLink({ to, label, Icon }: AppNavItem) {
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
            className={`size-5 shrink-0 ${isActive ? 'text-accent' : ''}`}
            strokeWidth={1.9}
            aria-hidden
          />
          <span className="sr-only lg:not-sr-only">{label}</span>
        </>
      )}
    </NavLink>
  );
}

export function AppLayout() {
  const [moreOpen, setMoreOpen] = useState(false);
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
        <nav aria-label={he.a11y.appNav} className="flex flex-1 flex-col gap-1 overflow-y-auto px-3 py-2">
          {APP_NAV.map((item) => (
            <SideLink key={item.to} {...item} />
          ))}
        </nav>
        <div className="border-t border-line p-3">
          <Link
            to="/b/demo-barber"
            title={he.app.overview.viewPage}
            className="flex min-h-11 items-center justify-center gap-3 rounded-[var(--radius-control)] px-3 text-[14px] font-medium text-ink/75 hover:bg-paper hover:text-ink lg:justify-start"
          >
            <ExternalLink className="size-5 shrink-0" aria-hidden />
            <span className="sr-only lg:not-sr-only">{he.app.overview.viewPage}</span>
          </Link>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-line bg-white/95 px-4 backdrop-blur-sm md:hidden">
          <Link to="/" aria-label={he.a11y.homeLink}>
            <Logo className="h-7 w-auto" />
          </Link>
        </header>
        <main
          id="main"
          className="mx-auto w-full max-w-[1400px] flex-1 px-4 pt-5 pb-28 sm:px-6 md:pb-10 lg:px-10 lg:pt-8"
        >
          <Outlet />
        </main>
      </div>

      {/* Mobile bottom navigation, safe-area aware */}
      <nav
        aria-label={he.a11y.appNav}
        className="pb-safe fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-white md:hidden"
      >
        {PRIMARY_MOBILE.map(({ to, label, Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/app'}
            className={({ isActive }) =>
              `flex min-h-14 flex-col items-center justify-center gap-0.5 text-[12px] ${
                isActive ? 'font-bold text-ink' : 'font-medium text-muted'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <span
                  className={`flex h-7 w-12 items-center justify-center rounded-full transition-colors duration-[var(--duration-fast)] ${isActive ? 'bg-ink text-accent' : ''}`}
                >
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
          onClick={() => setMoreOpen(true)}
          className="flex min-h-14 flex-col items-center justify-center gap-0.5 text-[12px] font-medium text-muted"
        >
          <span className="flex h-7 w-12 items-center justify-center">
            <Ellipsis className="size-5" aria-hidden />
          </span>
          {n.more}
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
              </NavLink>
            </li>
          ))}
        </ul>
      </Dialog>
    </div>
  );
}
