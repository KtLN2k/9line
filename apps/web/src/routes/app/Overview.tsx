import { formatDuration, formatPrice } from '@9line/shared';
import { he } from '@9line/shared/i18n';
import { Ban, CalendarDays, ChevronDown, type LucideIcon, Paintbrush, Plus, Share2 } from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { Link } from 'react-router';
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
import { api } from '../../lib/api';
import { fmtDayMonth, fmtMinutes, fmtTime, fmtTodayLong } from '../../lib/format';
import { useSession } from '../../lib/session';
import { DATA_CHANGED, useLoad } from '../../lib/useLoad';
import { useTitle } from '../../lib/useTitle';
import { bizPath, useBusiness } from './BusinessContext';
import { BlockDialog, BookingDetailDialog, NewBookingDialog } from './bookingDialogs';
import { CalendarPrompt } from './CalendarPrompt';
import { ContactButtons } from './kit';
import { ShareLink } from './publish';

const to = he.app.overview;

interface DayBooking {
  id: string;
  startsAt: number;
  endsAt: number;
  status: BookingStatus;
  serviceName: string;
  priceAgorot: number;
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
}: {
  b: TodayBooking;
  tz: string;
  onOpen: (id: string) => void;
  highlight: boolean;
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
  const featured = new Set([current?.id, next?.id]);
  const rest = (data?.today ?? []).filter((b) => b.endsAt > now && !featured.has(b.id));
  const earlier = (data?.today ?? []).filter((b) => b.endsAt <= now && !featured.has(b.id));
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
          <p className="text-[15px] font-semibold text-accent-ink">
            {to.timeGreeting(hour)}
            {firstName ? `, ${firstName}` : ''}
          </p>
          <h1 className="text-[2.125rem] leading-[1.1] font-extrabold tracking-tight sm:text-[2.375rem]">
            {he.app.nav.overview}
          </h1>
          <p className="mt-1 text-[15px] text-muted">{fmtTodayLong(now, tz)}</p>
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
              {data.today.length === 0 ? (
                <p className="text-[15px] text-muted">{to.nothingToday}</p>
              ) : rest.length === 0 ? (
                <p className="text-[15px] text-muted">{current || next ? to.noneLater : to.noMoreToday}</p>
              ) : (
                <ul className="timeline" aria-label={to.timeline}>
                  {rest.map((b) => (
                    <DayRow key={b.id} b={b} tz={tz} onOpen={setOpen} highlight={flash === b.id} />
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
                      <DayRow key={b.id} b={b} tz={tz} onOpen={setOpen} highlight={flash === b.id} />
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
              <Stat label={to.todayCount} value={active.length} hint={to.completedToday(done)} />
              <Stat
                label={to.freeToday}
                value={data.free.minutes > 0 ? fmtMinutes(data.free.minutes) : '—'}
                hint={to.freeHint(data.free.staff)}
              />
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
