import { formatPrice } from '@9line/shared';
import { he } from '@9line/shared/i18n';
import { CalendarDays, ExternalLink, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import {
  type BookingStatus,
  Button,
  EmptyState,
  ErrorState,
  LinkButton,
  Ltr,
  Skeleton,
  StatusBadge,
} from '../../components/ui';
import { api } from '../../lib/api';
import { fmtDayMonth, fmtTime } from '../../lib/format';
import { useSession } from '../../lib/session';
import { useLoad } from '../../lib/useLoad';
import { useTitle } from '../../lib/useTitle';
import { bizPath, useBusiness } from './BusinessContext';
import { BookingDetailDialog, NewBookingDialog } from './bookingDialogs';
import { PageHeader } from './kit';
import { ShareLink } from './publish';

const to = he.app.overview;

interface OverviewData {
  timezone: string;
  slug: string;
  status: string;
  today: {
    id: string;
    startsAt: number;
    endsAt: number;
    status: BookingStatus;
    serviceName: string;
    customerName: string;
  }[];
  upcoming: { id: string; startsAt: number; serviceName: string; customerName: string }[];
  week: { booked: number; canceled: number; estimateAgorot: number };
}

function Stat({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-[var(--radius-card)] border border-line bg-white p-4">
      <span className="text-[13px] font-medium text-muted">{label}</span>
      <span className="text-[1.625rem] leading-none font-extrabold tabular-nums">{value}</span>
      {hint && <span className="text-[12px] text-muted">{hint}</span>}
    </div>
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
  const tz = bundle.business.timezone;
  const now = Date.now();
  const active = data?.today.filter((b) => b.status !== 'canceled') ?? [];
  const next = active.find((b) => b.endsAt > now);

  return (
    <>
      <PageHeader
        title={user?.name ? to.greeting(user.name.split(' ')[0] ?? '') : he.app.nav.overview}
        eyebrow={fmtDayMonth(now, tz)}
        actions={
          <Button variant="dark" onClick={() => setCreating(true)}>
            <Plus className="size-5" aria-hidden />
            {he.app.newBooking}
          </Button>
        }
      />
      {error && <ErrorState message={error.message} onRetry={reload} offline={error.code === 'OFFLINE'} />}
      {loading && !data && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-24 rounded-[var(--radius-card)]" />
          ))}
        </div>
      )}
      {data && (
        <div className="flex flex-col gap-6">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label={to.todayCount} value={active.length} />
            <Stat label={to.week} value={data.week.booked} />
            <Stat label={to.canceled} value={data.week.canceled} hint="השבוע" />
            <Stat
              label="הכנסה משוערת השבוע"
              value={formatPrice(data.week.estimateAgorot)}
              hint="לפי מחירי התורים שנקבעו או הושלמו — לא כסף שנגבה."
            />
          </div>

          <div className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            <section className="rounded-[var(--radius-card)] border border-line bg-white p-4 sm:p-5">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-[17px] font-extrabold">{he.app.today}</h2>
                <Link
                  to="/app/calendar"
                  className="text-[14px] font-bold underline decoration-accent decoration-2 underline-offset-4 hover:decoration-ink"
                >
                  {he.notifications.openCalendar}
                </Link>
              </div>
              {data.today.length === 0 ? (
                <EmptyState
                  title={he.app.emptyTitle}
                  body={he.app.emptyBody}
                  icon={<CalendarDays className="size-6" aria-hidden />}
                />
              ) : (
                <ul className="flex flex-col gap-2">
                  {data.today.map((b) => (
                    <li key={b.id}>
                      <button
                        type="button"
                        onClick={() => setOpen(b.id)}
                        className={`press flex w-full items-center gap-3 rounded-xl border p-3 text-start transition-colors duration-[var(--duration-fast)] hover:border-ink/40 ${b.id === next?.id ? 'border-accent bg-accent-soft' : 'border-line'}`}
                      >
                        <Ltr className="w-12 shrink-0 text-[15px] font-extrabold tabular-nums">
                          {fmtTime(b.startsAt, tz)}
                        </Ltr>
                        <span className="min-w-0 flex-1">
                          <span
                            className={`block truncate font-bold ${b.status === 'canceled' ? 'text-muted line-through' : ''}`}
                          >
                            {b.customerName}
                          </span>
                          <span className="block truncate text-[14px] text-muted">{b.serviceName}</span>
                        </span>
                        {b.id === next?.id ? (
                          <span className="rounded-full bg-ink px-2 py-0.5 text-[12px] font-bold text-white">
                            {to.nextUp}
                          </span>
                        ) : (
                          b.status !== 'confirmed' && <StatusBadge status={b.status} />
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <div className="flex flex-col gap-6">
              <section className="rounded-[var(--radius-card)] border border-line bg-white p-4 sm:p-5">
                <h2 className="mb-3 text-[17px] font-extrabold">תורים קרובים</h2>
                {data.upcoming.length === 0 ? (
                  <p className="text-[14px] text-muted">אין תורים קרובים.</p>
                ) : (
                  <ul className="divide-y divide-line">
                    {data.upcoming.map((b) => (
                      <li key={b.id}>
                        <button
                          type="button"
                          onClick={() => setOpen(b.id)}
                          className="flex w-full items-center gap-3 py-2.5 text-start hover:bg-paper"
                        >
                          <span className="w-24 shrink-0 text-[13px] text-muted">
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
              </section>
              <section className="rounded-[var(--radius-card)] border border-line bg-white p-4 sm:p-5">
                <h2 className="mb-3 text-[17px] font-extrabold">{he.app.pageEditor.link}</h2>
                {bundle.business.status === 'published' ? (
                  <ShareLink slug={bundle.business.slug} />
                ) : (
                  <div className="flex flex-col items-start gap-3">
                    <p className="text-[14px] text-muted">{to.unpublished}</p>
                    <LinkButton to="/onboarding" variant="primary">
                      {to.finishSetup}
                    </LinkButton>
                    <a
                      href={`/b/${bundle.business.slug}?preview=1`}
                      target="_blank"
                      rel="noopener"
                      className="inline-flex items-center gap-1 text-[14px] font-bold underline"
                    >
                      <ExternalLink className="size-4" aria-hidden />
                      {he.onboarding.publish.preview}
                    </a>
                  </div>
                )}
              </section>
            </div>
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
    </>
  );
}
