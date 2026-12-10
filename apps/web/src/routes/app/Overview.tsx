import { formatPrice } from '@9line/shared';
import { he } from '@9line/shared/i18n';
import {
  Ban,
  CalendarDays,
  CalendarPlus,
  ChevronLeft,
  type LucideIcon,
  Paintbrush,
  Share2,
} from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { Link } from 'react-router';
import {
  type BookingStatus,
  Dialog,
  EmptyState,
  ErrorState,
  LinkButton,
  Ltr,
  Skeleton,
  StatusBadge,
} from '../../components/ui';
import { api } from '../../lib/api';
import { fmtDayMonth, fmtMinutes, fmtTime } from '../../lib/format';
import { useSession } from '../../lib/session';
import { useLoad } from '../../lib/useLoad';
import { useTitle } from '../../lib/useTitle';
import { bizPath, useBusiness } from './BusinessContext';
import { BlockDialog, BookingDetailDialog, NewBookingDialog } from './bookingDialogs';
import { ContactButtons, PageHeader } from './kit';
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
    <div
      className={`flex flex-col gap-1 rounded-[var(--radius-card)] border border-line bg-white p-4 ${className}`}
    >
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
    <section className="rounded-[var(--radius-card)] border border-line bg-white p-4 sm:p-5">
      <div className="mb-3 flex items-center justify-between gap-3">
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
              className={`min-h-8 rounded-full px-3 text-[13px] font-bold ${days === d ? 'bg-ink text-white' : 'text-ink'}`}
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

/** Big, thumb-sized shortcuts: a row of five on every width, no horizontal scroll. */
function QuickActions({ items }: { items: QuickAction[] }) {
  const tile =
    'press flex h-full min-h-[5.25rem] flex-col items-center justify-center gap-2 rounded-[var(--radius-card)] border border-line bg-white px-1 py-3 text-center text-[12.5px] leading-tight font-bold transition-colors duration-[var(--duration-fast)] hover:border-ink/40 sm:text-[14px]';
  const icon = (Icon: LucideIcon, first: boolean) => (
    <span
      className={`flex size-10 items-center justify-center rounded-full ${first ? 'bg-ink text-accent' : 'bg-paper text-ink'}`}
    >
      <Icon className="size-5" strokeWidth={2} aria-hidden />
    </span>
  );
  return (
    <nav aria-label={to.quick}>
      <ul className="grid grid-cols-5 gap-2">
        {items.map((a, i) => (
          <li key={a.label} className="min-w-0">
            {'to' in a ? (
              <Link to={a.to} className={tile}>
                {icon(a.Icon, i === 0)}
                {a.label}
              </Link>
            ) : (
              <button type="button" onClick={a.onClick} className={`${tile} w-full`}>
                {icon(a.Icon, i === 0)}
                {a.label}
              </button>
            )}
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** The one thing an owner checks between clients: who is next, and how to reach them. */
function NextCard({
  booking,
  tz,
  now,
  onOpen,
}: {
  booking: OverviewData['upcoming'][number] | undefined;
  tz: string;
  now: number;
  onOpen: (id: string) => void;
}) {
  if (!booking)
    return (
      <section className="rounded-[var(--radius-card)] bg-ink p-5 text-white">
        <p className="text-[13px] font-bold text-accent">{to.nextBooking}</p>
        <p className="mt-1 text-[20px] font-extrabold">{to.nothingNext}</p>
        <p className="mt-1 text-[14px] text-white/70">{to.nothingNextBody}</p>
      </section>
    );
  const live = booking.startsAt <= now && booking.endsAt > now;
  const mins = Math.max(1, Math.round((booking.startsAt - now) / 60_000));
  const sameDay = fmtDayMonth(booking.startsAt, tz) === fmtDayMonth(now, tz);
  const when = live ? to.happeningNow : sameDay ? to.inMinutes(mins) : fmtDayMonth(booking.startsAt, tz);
  return (
    <section
      aria-labelledby="next-title"
      className="relative overflow-hidden rounded-[var(--radius-card)] bg-ink p-5 text-white"
    >
      <span aria-hidden className="absolute inset-y-0 start-0 w-1.5 bg-accent" />
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="next-title" className="text-[13px] font-bold text-accent">
            {sameDay || live ? to.nextUp : to.nextBooking}
            {when && <span className="font-medium text-white/70"> · {when}</span>}
          </h2>
          <p className="mt-1 truncate text-[22px] leading-tight font-extrabold">{booking.customerName}</p>
          <p className="truncate text-[15px] text-white/75">{booking.serviceName}</p>
        </div>
        <Ltr className="shrink-0 text-[2rem] leading-none font-extrabold tabular-nums">
          {fmtTime(booking.startsAt, tz)}
        </Ltr>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <ContactButtons phone={booking.customerPhone} variant="inverse" />
        <button
          type="button"
          onClick={() => onOpen(booking.id)}
          className="press ms-auto inline-flex min-h-11 items-center gap-1 rounded-[var(--radius-control)] px-3 text-[15px] font-bold text-white hover:bg-white/10"
        >
          {to.details}
          <ChevronLeft className="icon-dir size-4" aria-hidden />
        </button>
      </div>
    </section>
  );
}

export function OverviewPage() {
  const { bundle } = useBusiness();
  const { user } = useSession();
  useTitle(`${he.app.nav.overview} · 9line`);
  const { data, error, loading, reload } = useLoad(
    (signal) => api<OverviewData>(bizPath(bundle, '/overview'), { signal }),
    [bundle.business.id],
  );
  const [open, setOpen] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [blocking, setBlocking] = useState(false);
  const [sharing, setSharing] = useState(false);
  const tz = bundle.business.timezone;
  const now = Date.now();
  const active = data?.today.filter((b) => b.status !== 'canceled') ?? [];
  const done = active.filter((b) => b.status === 'completed').length;
  // Today's list carries the next booking when there is one; otherwise the first on a later day.
  const next =
    active.find((b) => b.status === 'confirmed' && b.endsAt > now) ??
    data?.upcoming.find((b) => b.endsAt > now);
  const later = data?.upcoming.filter((b) => b.startsAt >= now) ?? [];
  const published = bundle.business.status === 'published';

  const actions: QuickAction[] = [
    { label: to.actions.newBooking, Icon: CalendarPlus, onClick: () => setCreating(true) },
    { label: to.actions.block, Icon: Ban, onClick: () => setBlocking(true) },
    { label: to.actions.calendar, Icon: CalendarDays, to: '/app/calendar' },
    { label: to.actions.editPage, Icon: Paintbrush, to: '/app/page' },
    { label: to.actions.share, Icon: Share2, onClick: () => setSharing(true) },
  ];

  return (
    <>
      <PageHeader
        title={user?.name ? to.greeting(user.name.split(' ')[0] ?? '') : he.app.nav.overview}
        eyebrow={fmtDayMonth(now, tz)}
      />
      {error && <ErrorState message={error.message} onRetry={reload} offline={error.code === 'OFFLINE'} />}
      {loading && !data && (
        <div className="flex flex-col gap-4">
          <Skeleton className="h-40 rounded-[var(--radius-card)]" />
          <div className="grid grid-cols-5 gap-2">
            {[0, 1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-21 rounded-[var(--radius-card)]" />
            ))}
          </div>
        </div>
      )}
      {data && (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] lg:gap-6">
          {/* Main column: what is happening now. On a phone this is the whole first screen. */}
          <div className="flex min-w-0 flex-col gap-5">
            <NextCard booking={next} tz={tz} now={now} onOpen={setOpen} />
            <QuickActions items={actions} />
            <Panel
              title={he.app.today}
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
                <EmptyState
                  title={he.app.emptyTitle}
                  body={he.app.emptyBody}
                  icon={<CalendarDays className="size-6" aria-hidden />}
                />
              ) : (
                <ul className="flex flex-col gap-2">
                  {data.today.map((b) => {
                    const past = b.endsAt <= now;
                    const isNext = b.id === next?.id;
                    return (
                      <li key={b.id}>
                        <button
                          type="button"
                          onClick={() => setOpen(b.id)}
                          className={`press flex min-h-16 w-full items-center gap-3 rounded-xl border p-3 text-start transition-colors duration-[var(--duration-fast)] hover:border-ink/40 ${
                            isNext ? 'border-accent bg-accent-soft' : 'border-line'
                          } ${past && !isNext ? 'opacity-70' : ''}`}
                        >
                          <span className="flex w-14 shrink-0 flex-col">
                            <Ltr className="text-[15px] font-extrabold tabular-nums">
                              {fmtTime(b.startsAt, tz)}
                            </Ltr>
                            <Ltr className="text-[12px] text-muted tabular-nums">{fmtTime(b.endsAt, tz)}</Ltr>
                          </span>
                          <span className="min-w-0 flex-1">
                            <span
                              className={`block truncate font-bold ${b.status === 'canceled' ? 'text-muted line-through' : ''}`}
                            >
                              {b.customerName}
                            </span>
                            <span className="block truncate text-[14px] text-muted">
                              {b.serviceName}
                              {b.priceAgorot > 0 && ` · ${formatPrice(b.priceAgorot)}`}
                            </span>
                          </span>
                          {isNext ? (
                            <span className="rounded-full bg-ink px-2 py-0.5 text-[12px] font-bold text-white">
                              {to.nextUp}
                            </span>
                          ) : (
                            b.status !== 'confirmed' && <StatusBadge status={b.status} />
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Panel>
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
                <ul className="divide-y divide-line">
                  {later.map((b) => (
                    <li key={b.id}>
                      <button
                        type="button"
                        onClick={() => setOpen(b.id)}
                        className="flex min-h-13 w-full items-center gap-3 py-2.5 text-start hover:bg-paper"
                      >
                        <span className="w-32 shrink-0 text-[13px] whitespace-nowrap text-muted">
                          {fmtDayMonth(b.startsAt, tz)}
                          <Ltr className="block font-bold text-ink">{fmtTime(b.startsAt, tz)}</Ltr>
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-bold">{b.customerName}</span>
                          <span className="block truncate text-[13px] text-muted">{b.serviceName}</span>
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
        onChanged={reload}
      />
      {creating && (
        <NewBookingDialog bundle={bundle} open onClose={() => setCreating(false)} onCreated={reload} />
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
