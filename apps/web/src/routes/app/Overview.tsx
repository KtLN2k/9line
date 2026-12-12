import { formatDuration, formatPrice, parseIsoDate, weekdayOf } from '@9line/shared';
import { he } from '@9line/shared/i18n';
import {
  Ban,
  CalendarDays,
  Check,
  ChevronDown,
  Hourglass,
  type LucideIcon,
  Paintbrush,
  Plus,
  Share2,
} from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { StaffAvatar } from '../../components/booking/parts';
import { PushPrompt } from '../../components/PushNotifications';
import {
  type BookingStatus,
  Button,
  Dialog,
  ErrorState,
  LinkButton,
  Ltr,
  Skeleton,
  StatusBadge,
} from '../../components/ui';
import { ChevronForward } from '../../components/ui/DirIcons';
import { ApiFailure, api } from '../../lib/api';
import { fmtDayMonth, fmtMinutes, fmtTime, fmtTodayLong } from '../../lib/format';
import { useSession } from '../../lib/session';
import { useToast } from '../../lib/toast';
import { DATA_CHANGED, useLoad } from '../../lib/useLoad';
import { useTitle } from '../../lib/useTitle';
import { bizPath, useBusiness } from './BusinessContext';
import { BlockDialog, BookingDetailDialog, NewBookingDialog } from './bookingDialogs';
import { CalendarPrompt } from './CalendarPrompt';
import { ContactButtons } from './kit';
import { ShareLink } from './publish';
import { staffPhotoUrl } from './Team';

const to = he.app.overview;

interface DayBooking {
  id: string;
  startsAt: number;
  endsAt: number;
  status: BookingStatus;
  serviceName: string;
  priceAgorot: number;
  staffId?: string | null;
  customerName: string;
  customerPhone: string | null;
}

interface OverviewData {
  timezone: string;
  slug: string;
  status: string;
  today: DayBooking[];
  upcoming: Omit<DayBooking, 'status' | 'priceAgorot'>[];
  week: { booked: number; canceled: number; estimateAgorot: number };
  upcomingCount: number;
  free: { minutes: number; staff: number };
  /** Today and the six days after it, with the bookings each holds. */
  days?: { date: string; count: number }[];
  /** Manual approval: requests waiting for the owner's answer. */
  requests?: PendingRequest[];
}

interface PendingRequest {
  id: string;
  startsAt: number;
  endsAt: number;
  serviceName: string;
  priceAgorot: number;
  staffId: string | null;
  note: string | null;
  expiresAt: number;
  customerName: string;
  customerPhone: string | null;
}

const tq = he.requests;

/**
 * Requests that hold a time until the owner says yes or no. Approving books it at once; declining
 * asks first, because the customer is told and the time is freed.
 */
function RequestsPanel({
  requests,
  tz,
  staffName,
  onDone,
}: {
  requests: PendingRequest[];
  tz: string;
  staffName: (id: string | null) => string | undefined;
  onDone: (bookingId?: string) => void;
}) {
  const { bundle } = useBusiness();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [declining, setDeclining] = useState<PendingRequest | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function act(r: PendingRequest, how: 'approve' | 'decline') {
    setBusy(`${r.id}:${how}`);
    setError(null);
    try {
      const res = await api<{ bookingId?: string }>(bizPath(bundle, `/requests/${r.id}/${how}`), {
        method: 'POST',
      });
      toast(how === 'approve' ? tq.approved(r.customerName) : tq.declined);
      setDeclining(null);
      onDone(res.bookingId);
    } catch (err) {
      setError(err instanceof ApiFailure ? err.message : he.errors.INTERNAL);
      setDeclining(null);
      onDone();
    } finally {
      setBusy(null);
    }
  }
  return (
    <section aria-labelledby="ov-requests-title" className="ov-requests p-4 sm:p-5">
      <div className="mb-2 flex items-center gap-2.5">
        <span className="grid size-9 place-items-center rounded-xl bg-[#fdf1dc] text-[#8a5a00]" aria-hidden>
          <Hourglass className="size-[18px]" />
        </span>
        <div className="min-w-0">
          <h2 id="ov-requests-title" className="text-[17px] leading-tight font-extrabold">
            {tq.panelTitle}
          </h2>
          <p className="text-[13.5px] text-muted">{tq.panelCount(requests.length)}</p>
        </div>
      </div>
      {error && (
        <p role="alert" className="mb-2 rounded-lg bg-danger/8 p-2.5 text-[14px] font-medium text-danger">
          {error}
        </p>
      )}
      <ul>
        {requests.map((r) => {
          const who = staffName(r.staffId);
          return (
            <li key={r.id} className="ov-request flex flex-wrap items-center gap-x-4 gap-y-3 py-3">
              <div className="min-w-0 flex-1 basis-56">
                <p className="truncate text-[16px] font-extrabold">{r.customerName}</p>
                <p className="text-[14.5px]">
                  {r.serviceName} · {fmtDayMonth(r.startsAt, tz)} ·{' '}
                  <Ltr className="font-bold">{fmtTime(r.startsAt, tz)}</Ltr>
                  {who && <span className="text-muted"> · {who}</span>}
                </p>
                {r.note && <p className="mt-0.5 line-clamp-2 text-[13.5px] text-muted">״{r.note}״</p>}
                <p className="mt-0.5 text-[12.5px] font-semibold text-[#8a5a00]">
                  {tq.openUntil(`${fmtDayMonth(r.expiresAt, tz)} ${fmtTime(r.expiresAt, tz)}`)}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Button
                  size="sm"
                  variant="primary"
                  loading={busy === `${r.id}:approve`}
                  disabled={busy !== null}
                  aria-label={tq.approveLabel(r.customerName)}
                  onClick={() => void act(r, 'approve')}
                >
                  <Check className="size-4" aria-hidden />
                  {tq.approve}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy !== null}
                  aria-label={tq.declineLabel(r.customerName)}
                  onClick={() => setDeclining(r)}
                >
                  {tq.decline}
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
      <Dialog
        open={declining !== null}
        onClose={() => setDeclining(null)}
        title={tq.declineConfirmTitle}
        variant="modal"
        size="sm"
        footer={
          <>
            <Button
              variant="danger"
              loading={declining !== null && busy === `${declining.id}:decline`}
              onClick={() => declining && void act(declining, 'decline')}
            >
              {tq.declineConfirm}
            </Button>
            <Button variant="ghost" onClick={() => setDeclining(null)}>
              {tq.keep}
            </Button>
          </>
        }
      >
        <p>{declining ? tq.declineConfirmBody(declining.customerName) : ''}</p>
      </Dialog>
    </section>
  );
}

function Stat({
  label,
  value,
  hint,
  className = '',
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  className?: string;
}) {
  return (
    <div className={`flex flex-col gap-1 rounded-[var(--radius-card)] bg-white p-4 shadow-card ${className}`}>
      <span className="text-[13px] font-medium text-muted">{label}</span>
      <span
        className={`leading-tight font-extrabold tabular-nums ${typeof value === 'string' && value.length > 9 ? 'text-[1.125rem] sm:text-[1.25rem]' : 'text-[1.5rem]'}`}
      >
        {value}
      </span>
      {hint && <span className="text-[12px] leading-snug text-muted">{hint}</span>}
    </div>
  );
}

function Panel({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-[var(--radius-card)] bg-white p-5 shadow-card">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-[17px] font-extrabold">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

interface Analytics {
  totals: { page_view: number; booking_started: number; booking_completed: number };
  byDevice: { mobile: { page_view: number }; desktop: { page_view: number } };
  conversion: number | null;
}

/** Anonymous counters for the public page (no visitor data exists to show). */
function PageStats() {
  const { bundle } = useBusiness();
  const ts = he.app.overview.pageStats;
  const [days, setDays] = useState<7 | 30>(30);
  const { data } = useLoad(
    (signal) => api<{ analytics: Analytics }>(bizPath(bundle, `/analytics?days=${days}`), { signal }),
    [bundle.business.id, days],
  );
  const a = data?.analytics;
  const views = a?.totals.page_view ?? 0;
  const mobileShare = views ? Math.round(((a?.byDevice.mobile.page_view ?? 0) / views) * 100) : null;
  return (
    <Panel
      title={ts.title}
      action={
        <fieldset className="flex gap-1 rounded-full bg-paper p-1">
          <legend className="sr-only">{ts.range}</legend>
          {([7, 30] as const).map((d) => (
            <button
              key={d}
              type="button"
              aria-pressed={days === d}
              onClick={() => setDays(d)}
              className={`min-h-8 rounded-full px-3 text-[13px] font-bold ${days === d ? 'bg-accent text-white shadow-cta' : 'text-ink/75'}`}
            >
              {ts.days(d)}
            </button>
          ))}
        </fieldset>
      }
    >
      {!a ? (
        <div className="h-24 animate-pulse rounded-lg bg-paper" />
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
            {(
              [
                [ts.views, views],
                [ts.started, a.totals.booking_started],
                [ts.completed, a.totals.booking_completed],
                [ts.conversion, a.conversion === null ? '—' : `${Math.round(a.conversion * 1000) / 10}%`],
              ] as const
            ).map(([label, value]) => (
              <div key={label} className="flex flex-col">
                <dt className="text-[13px] text-muted">{label}</dt>
                <dd className="text-[1.25rem] font-extrabold tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-[12px] leading-snug text-muted">
            {mobileShare !== null && `${ts.mobileShare(mobileShare)} `}
            {ts.privacy}
          </p>
        </>
      )}
    </Panel>
  );
}

type QuickAction = { label: string; Icon: LucideIcon } & ({ onClick: () => void } | { to: string });

/** Big, thumb-sized shortcuts: one row on every width, no horizontal scroll. */
function QuickActions({ items }: { items: QuickAction[] }) {
  const tile =
    'press flex h-full min-h-[5.5rem] flex-col items-center justify-center gap-2 rounded-[var(--radius-card)] bg-white px-1 py-3 text-center text-[12.5px] leading-tight font-bold shadow-card transition-shadow duration-[var(--duration-fast)] hover:shadow-float sm:text-[14px]';
  const chips = [
    'bg-accent-soft text-accent-ink',
    'bg-pink-soft text-pink',
    'bg-[#e7f6ee] text-success',
    'bg-[#fff1dc] text-warning',
  ];
  const icon = (Icon: LucideIcon, i: number) => (
    <span className={`flex size-11 items-center justify-center rounded-2xl ${chips[i % chips.length]}`}>
      <Icon className="size-5" strokeWidth={2} aria-hidden />
    </span>
  );
  return (
    <nav aria-label={to.quick}>
      <ul className="grid grid-cols-4 gap-2.5">
        {items.map((a, i) => (
          <li key={a.label} className="min-w-0">
            {'to' in a ? (
              <Link to={a.to} className={tile}>
                {icon(a.Icon, i)}
                {a.label}
              </Link>
            ) : (
              <button type="button" onClick={a.onClick} className={`${tile} w-full`}>
                {icon(a.Icon, i)}
                {a.label}
              </button>
            )}
          </li>
        ))}
      </ul>
    </nav>
  );
}

type TodayBooking = OverviewData['today'][number];

const minutesOf = (b: { startsAt: number; endsAt: number }) => Math.round((b.endsAt - b.startsAt) / 60_000);

/** Today at a glance: clients, the day's estimated income and the time still free. */
function TodaySummary({
  clients,
  done,
  incomeAgorot,
  freeMinutes,
  freeStaff,
}: {
  clients: number;
  done: number;
  incomeAgorot: number;
  freeMinutes: number;
  freeStaff: number;
}) {
  return (
    <section aria-label={to.todaySummary} className="ov-summary">
      <div className="ov-figure">
        <span className="ov-figure-label">{to.todayClients}</span>
        <span className="ov-figure-value">{clients}</span>
        {done > 0 && <span className="ov-figure-hint">{to.completedToday(done)}</span>}
      </div>
      <div className="ov-figure">
        <span className="ov-figure-label">
          {to.todayIncome}
          <span className="ov-tag">{to.estimateTag}</span>
        </span>
        <span className="ov-figure-value">{formatPrice(incomeAgorot)}</span>
        <span className="ov-figure-hint">{to.todayIncomeHint}</span>
      </div>
      <div className="ov-figure">
        <span className="ov-figure-label">{to.freeToday}</span>
        <span className="ov-figure-value">{freeMinutes > 0 ? fmtMinutes(freeMinutes) : '—'}</span>
        <span className="ov-figure-hint">{to.freeHint(freeStaff)}</span>
      </div>
    </section>
  );
}

/** The coming week as a strip of days, each opening that day in the calendar. */
function WeekStrip({ days }: { days: { date: string; count: number }[] }) {
  return (
    <nav aria-label={to.daysAhead} className="ov-days">
      <ul>
        {days.map((d, i) => {
          const date = parseIsoDate(d.date);
          if (!date) return null;
          return (
            <li key={d.date}>
              <Link
                to={`/app/calendar?view=day&date=${d.date}`}
                className="ov-day press"
                data-today={i === 0 || undefined}
                data-busy={d.count > 0 || undefined}
              >
                <span className="ov-day-name">
                  {i === 0 ? to.dayToday : he.weekdaysShort[weekdayOf(date)]}
                </span>
                <span className="ov-day-num">{date.day}</span>
                <span className="ov-day-count" aria-hidden>
                  {d.count || '·'}
                </span>
                <span className="sr-only">{`.${date.month}, ${to.dayBookings(d.count)}`}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Filters the day's timeline by a member of the team, with each one's count for today. */
function StaffChips({
  staff,
  counts,
  total,
  value,
  onChange,
}: {
  staff: { id: string; displayName: string; photoVersion: number | null }[];
  counts: Map<string, number>;
  total: number;
  value: string | null;
  onChange: (id: string | null) => void;
}) {
  return (
    <fieldset className="ov-chips">
      <legend className="sr-only">{to.staffFilter}</legend>
      <button
        type="button"
        className="ov-chip press"
        aria-pressed={value === null}
        onClick={() => onChange(null)}
      >
        {to.allStaff}
        <span className="ov-chip-count">{total}</span>
      </button>
      {staff.map((s) => (
        <button
          key={s.id}
          type="button"
          className="ov-chip press"
          aria-pressed={value === s.id}
          onClick={() => onChange(value === s.id ? null : s.id)}
        >
          <StaffAvatar name={s.displayName} photo={staffPhotoUrl(s.id, s.photoVersion)} size="sm" />
          {s.displayName}
          <span className="ov-chip-count">{counts.get(s.id) ?? 0}</span>
        </button>
      ))}
    </fieldset>
  );
}

/**
 * The answer to "who is here now, and who is next?". A treatment in progress is shown as "now" and
 * the following client separately, so the owner never mistakes one for the other. Canceled bookings
 * are never "next".
 */
function NowNext({
  current,
  next,
  later,
  empty,
  tz,
  now,
  onOpen,
  onAdd,
}: {
  current: TodayBooking | undefined;
  next: TodayBooking | undefined;
  later: OverviewData['upcoming'][number] | undefined;
  /** Nothing today and nothing coming up: the honest "no bookings yet" state. */
  empty: boolean;
  tz: string;
  now: number;
  onOpen: (id: string) => void;
  onAdd: () => void;
}) {
  if (!current && !next)
    return (
      <section aria-labelledby="now-title" className="hero-card rounded-[var(--radius-card)] p-5 text-white">
        <h2 id="now-title" className="text-[20px] font-extrabold">
          {empty ? he.app.emptyTitle : to.noMoreToday}
        </h2>
        <p className="mt-1 text-[14px] text-white/90">
          {later
            ? to.nextOn(
                `${fmtDayMonth(later.startsAt, tz)} ${fmtTime(later.startsAt, tz)} · ${later.customerName}`,
              )
            : empty
              ? he.app.emptyBody
              : to.noMoreTodayBody}
        </p>
        <Button variant="inverse" className="mt-4 text-accent-ink" onClick={onAdd}>
          <Plus className="size-5" aria-hidden />
          {to.addBooking}
        </Button>
      </section>
    );
  const main = current ?? next;
  if (!main) return null;
  const live = main === current;
  const mins = Math.max(1, Math.round((main.startsAt - now) / 60_000));
  return (
    <section
      aria-labelledby="now-title"
      className="hero-card overflow-hidden rounded-[var(--radius-card)] text-white"
    >
      <div className="relative p-5">
        <h2 id="now-title" className="flex items-center gap-2 text-[13px] font-bold text-white">
          {live ? (
            <>
              <span aria-hidden className="live-dot size-2 rounded-full bg-[#7dffb5]" />
              {to.now}
              <span className="font-medium text-white/90">· {to.nowUntil(fmtTime(main.endsAt, tz))}</span>
            </>
          ) : (
            <>
              {to.nextUp}
              <span className="font-medium text-white/90">
                · {to.inMinutes(mins) || fmtTime(main.startsAt, tz)}
              </span>
            </>
          )}
        </h2>
        <div className="mt-1 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-[24px] leading-tight font-extrabold">{main.customerName}</p>
            <p className="truncate text-[15px] text-white/90">
              {main.serviceName} · {formatDuration(minutesOf(main))}
            </p>
          </div>
          <Ltr className="shrink-0 text-[2rem] leading-none font-extrabold tabular-nums">
            {fmtTime(main.startsAt, tz)}
          </Ltr>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <ContactButtons phone={main.customerPhone} variant="inverse" />
          <button
            type="button"
            onClick={() => onOpen(main.id)}
            className="press ms-auto inline-flex min-h-11 items-center gap-1 rounded-full bg-white/15 px-4 text-[15px] font-bold text-white hover:bg-white/25"
          >
            {to.details}
            <ChevronForward className="size-4" aria-hidden />
          </button>
        </div>
      </div>
      {live && (
        <div className="relative border-t border-white/20 bg-black/10 px-5 py-3">
          {next ? (
            <button
              type="button"
              onClick={() => onOpen(next.id)}
              className="tap tap-dark -mx-2 flex min-h-11 w-[calc(100%+1rem)] items-center gap-3 rounded-lg px-2 text-start"
            >
              <span className="shrink-0 rounded-full bg-white/20 px-2 py-0.5 text-[12px] font-bold">
                {to.afterThis}
              </span>
              <Ltr className="shrink-0 font-extrabold tabular-nums">{fmtTime(next.startsAt, tz)}</Ltr>
              <span className="min-w-0 flex-1 truncate">
                <span className="font-bold">{next.customerName}</span>
                <span className="text-white/90"> · {next.serviceName}</span>
              </span>
              <ChevronForward className="size-4 shrink-0" aria-hidden />
            </button>
          ) : (
            <p className="text-[14px] text-white/90">{to.noneLater}</p>
          )}
        </div>
      )}
    </section>
  );
}

function DayRow({
  b,
  tz,
  onOpen,
  highlight,
  staffName,
}: {
  b: TodayBooking;
  tz: string;
  onOpen: (id: string) => void;
  highlight: boolean;
  /** Shown when the team has more than one member and the list is not filtered. */
  staffName?: string;
}) {
  const canceled = b.status === 'canceled';
  return (
    <li className="tl-item">
      <span aria-hidden className={`tl-time ${canceled ? 'text-muted line-through' : ''}`}>
        <Ltr>{fmtTime(b.startsAt, tz)}</Ltr>
      </span>
      <span aria-hidden className="tl-dot" />
      <button
        type="button"
        data-booking={b.id}
        onClick={() => onOpen(b.id)}
        className={`tap flex min-h-16 min-w-0 flex-1 items-center gap-3 rounded-2xl bg-paper px-4 py-3 text-start hover:bg-accent-soft ${
          highlight ? 'row-flash ring-2 ring-accent' : ''
        }`}
      >
        <span className="min-w-0 flex-1">
          <Ltr className="sr-only">{`${fmtTime(b.startsAt, tz)} `}</Ltr>
          <span className={`block truncate font-bold ${canceled ? 'text-muted line-through' : ''}`}>
            {b.customerName}
          </span>
          <span className="block truncate text-[14px] text-muted">
            {b.serviceName} · {fmtMinutes(minutesOf(b))}
            {b.priceAgorot > 0 && ` · ${formatPrice(b.priceAgorot)}`}
            {staffName && ` · ${to.withStaff(staffName)}`}
          </span>
        </span>
        {b.status !== 'confirmed' && <StatusBadge status={b.status} />}
      </button>
    </li>
  );
}

export function OverviewPage() {
  const { bundle } = useBusiness();
  useTitle(`${he.app.nav.overview} · 9line`);
  const { data, error, loading, reload } = useLoad(
    (signal) => api<OverviewData>(bizPath(bundle, '/overview'), { signal }),
    [bundle.business.id],
  );
  const [open, setOpen] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [blocking, setBlocking] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [staffFilter, setStaffFilter] = useState<string | null>(null);
  // The booking that just changed (saved here or created) is marked for a moment after the refresh.
  const [flash, setFlash] = useState<string | null>(null);
  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(null), 2400);
    return () => clearTimeout(t);
  }, [flash]);
  // A booking added from the tab bar's "+" is marked once the list refreshes.
  useEffect(() => {
    const onChanged = (e: Event) => {
      const id = (e as CustomEvent<{ bookingId?: string }>).detail?.bookingId;
      if (id) setFlash(id);
    };
    window.addEventListener(DATA_CHANGED, onChanged);
    return () => window.removeEventListener(DATA_CHANGED, onChanged);
  }, []);
  // Kept current on its own: every two minutes while on screen, and when the owner comes back to it.
  useEffect(() => {
    const visible = () => document.visibilityState === 'visible';
    const t = setInterval(() => visible() && reload(), 120_000);
    const back = () => visible() && reload();
    document.addEventListener('visibilitychange', back);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', back);
    };
  }, [reload]);
  const session = useSession();
  const firstName = session.user?.name?.trim().split(/\s+/)[0];
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', {
      hour: 'numeric',
      hourCycle: 'h23',
      timeZone: bundle.business.timezone,
    }).format(Date.now()),
  );
  const tz = bundle.business.timezone;
  const now = Date.now();
  const active = data?.today.filter((b) => b.status !== 'canceled') ?? [];
  const done = active.filter((b) => b.status === 'completed').length;
  const current = active.find((b) => b.status === 'confirmed' && b.startsAt <= now && b.endsAt > now);
  const next = active.find((b) => b.status === 'confirmed' && b.startsAt > now);
  // Same rule as the weekly estimate: a visit counts once it is confirmed or done, never a no-show.
  const incomeAgorot = active
    .filter((b) => b.status === 'confirmed' || b.status === 'completed')
    .reduce((sum, b) => sum + (b.priceAgorot || 0), 0);
  const team = bundle.staff.filter((s) => s.isActive);
  const multiStaff = team.length > 1;
  const staffName = new Map(team.map((s) => [s.id, s.displayName]));
  const staffCounts = new Map<string, number>();
  for (const b of active) if (b.staffId) staffCounts.set(b.staffId, (staffCounts.get(b.staffId) ?? 0) + 1);
  const mine = (b: TodayBooking) => !staffFilter || b.staffId === staffFilter;
  // With a filter, the list holds all of that person's day, the featured bookings included.
  const featured = new Set(staffFilter ? [] : [current?.id, next?.id]);
  const rest = (data?.today ?? []).filter((b) => b.endsAt > now && !featured.has(b.id) && mine(b));
  const earlier = (data?.today ?? []).filter((b) => b.endsAt <= now && !featured.has(b.id) && mine(b));
  const rowStaff = (b: TodayBooking) =>
    multiStaff && !staffFilter && b.staffId ? staffName.get(b.staffId) : undefined;
  const later = data?.upcoming.filter((b) => b.startsAt >= now) ?? [];
  const published = bundle.business.status === 'published';

  const actions: QuickAction[] = [
    { label: to.actions.block, Icon: Ban, onClick: () => setBlocking(true) },
    { label: to.actions.calendar, Icon: CalendarDays, to: '/app/calendar' },
    { label: to.actions.editPage, Icon: Paintbrush, to: '/app/page' },
    { label: to.actions.share, Icon: Share2, onClick: () => setSharing(true) },
  ];
  const changed = (id: string) => {
    setFlash(id);
    reload();
  };

  return (
    <>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[15px] font-semibold text-muted">
            {to.timeGreeting(hour)} · {fmtTodayLong(now, tz)}
          </p>
          <h1 className="ov-hello text-[2.125rem] leading-[1.1] font-extrabold tracking-tight sm:text-[2.5rem]">
            {firstName ? (
              <>
                {to.hello}, <span className="ov-hello-name">{firstName}</span>
              </>
            ) : (
              he.app.nav.overview
            )}
          </h1>
        </div>
        {/* Phones add from the tab bar's "+". */}
        <div className="hidden md:block">
          <Button variant="primary" onClick={() => setCreating(true)}>
            <Plus className="size-5" aria-hidden />
            {to.addBooking}
          </Button>
        </div>
      </div>
      {error && <ErrorState message={error.message} onRetry={reload} offline={error.code === 'OFFLINE'} />}
      {loading && !data && (
        <div className="flex flex-col gap-4">
          <Skeleton className="h-40 rounded-[var(--radius-card)]" />
          <Skeleton className="h-48 rounded-[var(--radius-card)]" />
        </div>
      )}
      {data && (
        <div className="mb-5 flex flex-col gap-4">
          {data.requests && data.requests.length > 0 && (
            <RequestsPanel
              requests={data.requests}
              tz={tz}
              staffName={(id) => (multiStaff && id ? staffName.get(id) : undefined)}
              onDone={(id) => (id ? changed(id) : reload())}
            />
          )}
          <TodaySummary
            clients={active.length}
            done={done}
            incomeAgorot={incomeAgorot}
            freeMinutes={data.free.minutes}
            freeStaff={data.free.staff}
          />
          {data.days && data.days.length > 0 && <WeekStrip days={data.days} />}
        </div>
      )}
      {data && (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] lg:gap-6">
          {/* Main column: who is here now, who is next, the rest of today. */}
          <div className="flex min-w-0 flex-col gap-5">
            <CalendarPrompt bundle={bundle} />
            <PushPrompt />
            <NowNext
              current={current}
              next={next}
              later={later[0]}
              empty={!data?.today.length && !later.length}
              tz={tz}
              now={now}
              onOpen={setOpen}
              onAdd={() => setCreating(true)}
            />
            <Panel
              title={to.restOfDay}
              action={
                <Link
                  to="/app/calendar"
                  className="text-[14px] font-bold underline decoration-accent decoration-2 underline-offset-4 hover:decoration-ink"
                >
                  {he.notifications.openCalendar}
                </Link>
              }
            >
              {multiStaff && data.today.length > 0 && (
                <StaffChips
                  staff={team}
                  counts={staffCounts}
                  total={active.length}
                  value={staffFilter}
                  onChange={setStaffFilter}
                />
              )}
              {data.today.length === 0 ? (
                <p className="text-[15px] text-muted">{to.nothingToday}</p>
              ) : rest.length === 0 ? (
                <p className="text-[15px] text-muted">
                  {staffFilter ? to.noneLaterStaff : current || next ? to.noneLater : to.noMoreToday}
                </p>
              ) : (
                <ul className="timeline" aria-label={to.timeline}>
                  {rest.map((b) => (
                    <DayRow
                      key={b.id}
                      b={b}
                      tz={tz}
                      onOpen={setOpen}
                      highlight={flash === b.id}
                      staffName={rowStaff(b)}
                    />
                  ))}
                </ul>
              )}
              {earlier.length > 0 && (
                <details className="group mt-3">
                  <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-[14px] font-bold text-muted hover:text-ink">
                    <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden />
                    {to.earlierToday(earlier.length)}
                  </summary>
                  <ul className="timeline mt-2 opacity-80">
                    {earlier.map((b) => (
                      <DayRow
                        key={b.id}
                        b={b}
                        tz={tz}
                        onOpen={setOpen}
                        highlight={flash === b.id}
                        staffName={rowStaff(b)}
                      />
                    ))}
                  </ul>
                </details>
              )}
            </Panel>
            <QuickActions items={actions} />
          </div>

          {/* Side column: the numbers, then what is coming. */}
          <div className="flex min-w-0 flex-col gap-5">
            <div className="grid grid-cols-2 gap-3">
              <Stat label={to.upcomingTotal} value={data.upcomingCount} />
              <Stat label={to.canceledWeek} value={data.week.canceled} />
              <Stat
                className="col-span-2"
                label={to.estimateWeek}
                value={formatPrice(data.week.estimateAgorot)}
                hint={to.estimateWeekHint}
              />
            </div>
            <Panel title={to.upcoming}>
              {later.length === 0 ? (
                <p className="text-[14px] text-muted">{to.nothingLater}</p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {later.map((b) => (
                    <li key={b.id}>
                      <button
                        type="button"
                        onClick={() => setOpen(b.id)}
                        className="tap flex min-h-16 w-full items-center gap-3 rounded-2xl bg-paper p-3 text-start hover:bg-accent-soft"
                      >
                        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-white text-pink shadow-card">
                          <CalendarDays className="size-5" aria-hidden />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-bold">{b.customerName}</span>
                          <span className="block truncate text-[13px] text-muted">{b.serviceName}</span>
                        </span>
                        <span className="shrink-0 text-end text-[12px] whitespace-nowrap text-muted">
                          {fmtDayMonth(b.startsAt, tz)}
                          <Ltr className="block text-[14px] font-bold text-ink">
                            {fmtTime(b.startsAt, tz)}
                          </Ltr>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
            {published && <PageStats />}
            {!published && (
              <Panel title={he.app.pageEditor.link}>
                <div className="flex flex-col items-start gap-3">
                  <p className="text-[14px] text-muted">{to.unpublished}</p>
                  <LinkButton to="/onboarding" variant="primary">
                    {to.finishSetup}
                  </LinkButton>
                </div>
              </Panel>
            )}
          </div>
        </div>
      )}
      <BookingDetailDialog
        bundle={bundle}
        bookingId={open}
        onClose={() => setOpen(null)}
        onChanged={() => open && changed(open)}
      />
      {creating && (
        <NewBookingDialog bundle={bundle} open onClose={() => setCreating(false)} onCreated={changed} />
      )}
      {blocking && <BlockDialog bundle={bundle} open onClose={() => setBlocking(false)} onCreated={reload} />}
      <Dialog open={sharing} onClose={() => setSharing(false)} title={to.sharePage} variant="sheet">
        {published ? (
          <ShareLink slug={bundle.business.slug} />
        ) : (
          <div className="flex flex-col items-start gap-3">
            <p className="text-[15px]">{to.unpublished}</p>
            <LinkButton to="/onboarding" variant="primary" onClick={() => setSharing(false)}>
              {to.finishSetup}
            </LinkButton>
            <a
              href={`/b/${bundle.business.slug}?preview=1`}
              target="_blank"
              rel="noopener"
              className="text-[14px] font-bold underline"
            >
              {he.onboarding.publish.preview}
            </a>
          </div>
        )}
      </Dialog>
    </>
  );
}
