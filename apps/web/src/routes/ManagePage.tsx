import { addDays, formatPrice, getZonedParts, toIsoDate, weekdayOf } from '@9line/shared';
import { he } from '@9line/shared/i18n';
import { CalendarClock, Phone, XCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { AddToCalendar } from '../components/booking/AddToCalendar';
import { ReminderButton } from '../components/booking/ReminderButton';
import { DayStrip, TimeSlots } from '../components/calendar/SlotPicker';
import {
  type BookingStatus,
  Button,
  buttonClass,
  Container,
  Dialog,
  ErrorState,
  FormError,
  Logo,
  Ltr,
  Skeleton,
  SkipLink,
  StatusBadge,
} from '../components/ui';
import { ApiFailure, api } from '../lib/api';
import { fmtLongDate, fmtPhone, fmtTime } from '../lib/format';
import { saveBooking } from '../lib/myBookings';
import { useLoad } from '../lib/useLoad';
import { useTitle } from '../lib/useTitle';

const tm = he.manage;

interface ManageData {
  booking: {
    code: string;
    status: BookingStatus;
    startsAt: number;
    endsAt: number;
    serviceName: string;
    priceAgorot: number;
    customerName: string;
    canChange: boolean;
    changeDeadline: number;
  };
  business: {
    slug: string;
    name: string;
    timezone: string;
    address: string | null;
    phone: string | null;
    cancellationPolicy: string | null;
  };
}

interface RequestData {
  request: {
    status: 'pending' | 'declined' | 'expired' | 'withdrawn';
    startsAt: number;
    endsAt: number;
    serviceName: string;
    priceAgorot: number;
    expiresAt: number;
  };
  business: { slug: string; name: string; timezone: string; address: string | null; phone: string | null };
}

export function ManagePage() {
  const { token = '' } = useParams();
  useTitle(`${tm.title} · 9line`);
  const { data, error, loading, reload } = useLoad(
    (signal) => api<ManageData | RequestData>(`/public/manage/${encodeURIComponent(token)}`, { signal }),
    [token],
  );
  const [mode, setMode] = useState<'view' | 'cancel' | 'reschedule'>('view');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  // Links from the confirmation email (?action=reschedule|cancel) open the matching step once.
  // They only open it: nothing changes until the customer confirms, so a mail scanner that
  // follows the link cannot cancel anything.
  const [params, setParams] = useSearchParams();
  const action = params.get('action');
  useEffect(() => {
    if (!data || !action || !('booking' in data)) return;
    if (data.booking.canChange && (action === 'cancel' || action === 'reschedule')) setMode(action);
    setParams({}, { replace: true });
  }, [data, action, setParams]);
  // Opening the link on a device keeps the booking in "My bookings" there too.
  useEffect(() => {
    if (!data) return;
    const item = 'booking' in data ? data.booking : data.request;
    saveBooking({
      token,
      slug: data.business.slug,
      businessName: data.business.name,
      serviceName: item.serviceName,
      startsAt: item.startsAt,
    });
  }, [data, token]);

  async function cancel() {
    setBusy(true);
    setFormError(null);
    try {
      await api(`/public/manage/${encodeURIComponent(token)}/cancel`, { method: 'POST' });
      setMode('view');
      setDone(tm.canceledDone);
      reload();
    } catch (err) {
      setFormError(err instanceof ApiFailure ? err.message : he.errors.INTERNAL);
    } finally {
      setBusy(false);
    }
  }

  const request = data && 'request' in data ? data : null;
  const full = data && 'booking' in data ? data : null;
  const b = full?.booking;
  const biz = full?.business;
  const tz = biz?.timezone ?? 'Asia/Jerusalem';
  useEffect(() => {
    // While the business decides, the page keeps itself current.
    if (request?.request.status !== 'pending') return;
    const t = window.setInterval(reload, 60_000);
    return () => window.clearInterval(t);
  }, [request?.request.status, reload]);
  return (
    <div className="min-h-dvh bg-paper">
      <SkipLink />
      <header className="border-b border-line bg-white">
        <Container className="flex h-16 items-center">
          <Link to="/" aria-label={he.a11y.homeLink}>
            <Logo className="h-7 w-auto" />
          </Link>
        </Container>
      </header>
      <main id="main" className="mx-auto max-w-xl px-4 py-8 sm:py-12">
        {loading && !data && <Skeleton className="h-64 w-full rounded-[var(--radius-card)]" />}
        {error &&
          (error.code === 'NOT_FOUND' ? (
            <div className="rounded-[var(--radius-card)] border border-line/70 bg-white shadow-card p-6">
              <h1 className="text-[1.5rem] font-extrabold">{tm.invalid}</h1>
              <p className="mt-2 text-muted">{tm.invalidHint}</p>
            </div>
          ) : (
            <ErrorState message={error.message} onRetry={reload} offline={error.code === 'OFFLINE'} />
          ))}
        {request && <RequestView token={token} data={request} onChanged={reload} />}
        {b && biz && (
          <div className="flex flex-col gap-5">
            <div className="rounded-[var(--radius-card)] border border-line/70 bg-white shadow-card p-5 sm:p-6">
              <p className="text-[14px] text-muted">{tm.title}</p>
              <h1 className="mt-1 text-[1.625rem] leading-tight font-extrabold">
                {b.status === 'canceled' ? tm.canceledTitle : b.endsAt < Date.now() ? tm.pastTitle : biz.name}
              </h1>
              {done && (
                <p role="status" className="mt-3 rounded-lg bg-paper p-3 font-bold">
                  {done}
                </p>
              )}
              <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-[15px]">
                <dt className="text-muted">{he.booking.summaryService}</dt>
                <dd className="font-bold">{b.serviceName}</dd>
                <dt className="text-muted">{he.booking.summaryWhen}</dt>
                <dd className={`font-bold ${b.status === 'canceled' ? 'line-through' : ''}`}>
                  {fmtLongDate(b.startsAt, tz)} · <Ltr>{fmtTime(b.startsAt, tz)}</Ltr>
                </dd>
                <dt className="text-muted">{he.booking.summaryPrice}</dt>
                <dd>{formatPrice(b.priceAgorot)}</dd>
                {biz.address && (
                  <>
                    <dt className="text-muted">{he.booking.summaryWhere}</dt>
                    <dd>{biz.address}</dd>
                  </>
                )}
                <dt className="text-muted">{he.booking.confirmationNumber}</dt>
                <dd>
                  <Ltr className="font-bold">{b.code}</Ltr>
                </dd>
                <dt className="text-muted">סטטוס</dt>
                <dd>
                  <StatusBadge status={b.status} />
                </dd>
              </dl>
              {biz.cancellationPolicy && (
                <p className="mt-4 rounded-lg bg-paper p-3 text-[14px]">{biz.cancellationPolicy}</p>
              )}
              <FormError message={formError} />
              {b.status === 'confirmed' && b.endsAt > Date.now() && (
                <div className="mt-5 flex flex-wrap gap-2">
                  {b.canChange ? (
                    <>
                      <Button variant="dark" onClick={() => setMode('reschedule')}>
                        <CalendarClock className="size-4" aria-hidden />
                        {tm.reschedule}
                      </Button>
                      <Button variant="danger" onClick={() => setMode('cancel')}>
                        <XCircle className="size-4" aria-hidden />
                        {tm.cancel}
                      </Button>
                    </>
                  ) : (
                    <p className="text-[14px] text-muted">{tm.tooLate}</p>
                  )}
                </div>
              )}
              {b.status === 'confirmed' && b.endsAt > Date.now() && (
                <div className="mt-5">
                  <ReminderButton token={token} startsAt={b.startsAt} />
                </div>
              )}
              {b.status === 'confirmed' && b.endsAt > Date.now() && (
                <div className="mt-5">
                  <AddToCalendar
                    headingLevel={2}
                    manageToken={token}
                    event={{
                      title: `${b.serviceName} · ${biz.name}`,
                      startsAt: b.startsAt,
                      endsAt: b.endsAt,
                      details: `${he.booking.confirmationNumber}: ${b.code}`,
                      location: biz.address,
                      timeZone: tz,
                    }}
                  />
                </div>
              )}
              {b.canChange && b.status === 'confirmed' && (
                <p className="mt-3 text-[13px] text-muted">
                  שינוי וביטול אפשריים עד {fmtLongDate(b.changeDeadline, tz)}{' '}
                  <Ltr>{fmtTime(b.changeDeadline, tz)}</Ltr>.
                </p>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {biz.phone && (
                <a className={buttonClass('secondary')} href={`tel:${biz.phone}`}>
                  <Phone className="size-4" aria-hidden />
                  {tm.contactBusiness} · <Ltr>{fmtPhone(biz.phone)}</Ltr>
                </a>
              )}
              <Link className={buttonClass('ghost')} to={`/b/${biz.slug}`}>
                {b.status === 'canceled' ? tm.bookAgain : he.notifications.viewBusiness}
              </Link>
              <Link className={buttonClass('ghost')} to="/my">
                {he.myBookings.navLink}
              </Link>
            </div>
          </div>
        )}
      </main>
      <Dialog
        open={mode === 'cancel'}
        onClose={() => setMode('view')}
        title={tm.cancelConfirmTitle}
        variant="modal"
        size="sm"
        footer={
          <>
            <Button variant="danger" loading={busy} onClick={() => void cancel()}>
              {tm.cancelConfirm}
            </Button>
            <Button variant="ghost" onClick={() => setMode('view')}>
              {tm.keep}
            </Button>
          </>
        }
      >
        <p>{tm.cancelConfirmBody}</p>
      </Dialog>
      {b && biz && mode === 'reschedule' && (
        <Reschedule
          token={token}
          tz={tz}
          onClose={() => setMode('view')}
          onDone={() => {
            setMode('view');
            setDone(tm.rescheduled);
            reload();
          }}
        />
      )}
    </div>
  );
}

const tq = he.requests;

/** A booking that is still a request: where it stands, and a way to take it back while it waits. */
function RequestView({
  token,
  data,
  onChanged,
}: {
  token: string;
  data: RequestData;
  onChanged: () => void;
}) {
  const r = data.request;
  const biz = data.business;
  const tz = biz.timezone;
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const until = `${fmtLongDate(r.expiresAt, tz)} בשעה ${fmtTime(r.expiresAt, tz)}`;
  const [title, body] =
    r.status === 'pending'
      ? [tq.pendingTitle, tq.pendingBody(until)]
      : r.status === 'declined'
        ? [tq.declinedTitle, tq.declinedBody]
        : r.status === 'expired'
          ? [tq.expiredTitle, tq.expiredBody]
          : [tq.withdrawnTitle, null];
  async function withdraw() {
    setBusy(true);
    setError(null);
    try {
      await api(`/public/manage/${encodeURIComponent(token)}/withdraw`, { method: 'POST' });
      setAsking(false);
      onChanged();
    } catch (err) {
      setError(err instanceof ApiFailure ? err.message : he.errors.INTERNAL);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="flex flex-col gap-5">
      <div className="rounded-[var(--radius-card)] border border-line/70 bg-white p-5 shadow-card sm:p-6">
        <p className="text-[14px] text-muted">{biz.name}</p>
        <h1 className="mt-1 text-[1.625rem] leading-tight font-extrabold">{title}</h1>
        {body && <p className="mt-2 text-[15px]">{body}</p>}
        <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-[15px]">
          <dt className="text-muted">{he.booking.summaryService}</dt>
          <dd className="font-bold">{r.serviceName}</dd>
          <dt className="text-muted">{he.booking.summaryWhen}</dt>
          <dd className={`font-bold ${r.status === 'pending' ? '' : 'line-through'}`}>
            {fmtLongDate(r.startsAt, tz)} · <Ltr>{fmtTime(r.startsAt, tz)}</Ltr>
          </dd>
          <dt className="text-muted">{he.booking.summaryPrice}</dt>
          <dd>{formatPrice(r.priceAgorot)}</dd>
          {biz.address && (
            <>
              <dt className="text-muted">{he.booking.summaryWhere}</dt>
              <dd>{biz.address}</dd>
            </>
          )}
          {r.status === 'pending' && (
            <>
              <dt className="text-muted">סטטוס</dt>
              <dd>
                <span className="bk-pending-badge">{tq.statusPending}</span>
              </dd>
            </>
          )}
        </dl>
        <FormError message={error} />
        {r.status === 'pending' && (
          <div className="mt-5">
            <Button variant="danger" onClick={() => setAsking(true)}>
              <XCircle className="size-4" aria-hidden />
              {tq.withdraw}
            </Button>
          </div>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        {biz.phone && (
          <a className={buttonClass('secondary')} href={`tel:${biz.phone}`}>
            <Phone className="size-4" aria-hidden />
            {tm.contactBusiness} · <Ltr>{fmtPhone(biz.phone)}</Ltr>
          </a>
        )}
        <Link className={buttonClass(r.status === 'pending' ? 'ghost' : 'dark')} to={`/b/${biz.slug}`}>
          {r.status === 'pending' ? he.notifications.viewBusiness : tq.pickAnother}
        </Link>
        <Link className={buttonClass('ghost')} to="/my">
          {he.myBookings.navLink}
        </Link>
      </div>
      <Dialog
        open={asking}
        onClose={() => setAsking(false)}
        title={tq.withdrawConfirmTitle}
        variant="modal"
        size="sm"
        footer={
          <>
            <Button variant="danger" loading={busy} onClick={() => void withdraw()}>
              {tq.withdrawConfirm}
            </Button>
            <Button variant="ghost" onClick={() => setAsking(false)}>
              {tq.keep}
            </Button>
          </>
        }
      >
        <p>{tq.withdrawConfirmBody}</p>
      </Dialog>
    </div>
  );
}

function Reschedule({
  token,
  tz,
  onClose,
  onDone,
}: {
  token: string;
  tz: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const today = getZonedParts(Date.now(), tz);
  const [page, setPage] = useState(0);
  const [days, setDays] = useState<{ date: string; slots: { startsAt: number }[] }[] | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const [slot, setSlot] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const start = addDays(today, page * 7);
  // biome-ignore lint/correctness/useExhaustiveDependencies: refetch per page
  useEffect(() => {
    const ctrl = new AbortController();
    setDays(null);
    api<{ days: { date: string; slots: { startsAt: number }[] }[] }>(
      `/public/manage/${encodeURIComponent(token)}/availability?from=${toIsoDate(start)}&days=7`,
      { signal: ctrl.signal },
    ).then(
      (r) => {
        setDays(r.days);
        setDay(r.days.find((d) => d.slots.length)?.date ?? null);
      },
      (err) =>
        (err as Error).name !== 'AbortError' &&
        setError(err instanceof ApiFailure ? err.message : he.errors.INTERNAL),
    );
    return () => ctrl.abort();
  }, [page, token]);
  async function confirm() {
    if (!slot) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/public/manage/${encodeURIComponent(token)}/reschedule`, {
        method: 'POST',
        json: { startsAt: slot },
      });
      onDone();
    } catch (err) {
      setError(err instanceof ApiFailure ? err.message : he.errors.INTERNAL);
      if (err instanceof ApiFailure && err.code === 'SLOT_TAKEN') {
        setSlot(null);
        setPage((p) => p);
      }
    } finally {
      setBusy(false);
    }
  }
  const todayIso = toIsoDate(today);
  const options = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(start, i);
    const iso = toIsoDate(d);
    const available = !!days?.find((x) => x.date === iso)?.slots.length;
    return {
      key: iso,
      weekday: iso === todayIso ? he.booking.today : (he.weekdaysShort[weekdayOf(d)] ?? ''),
      date: `${d.day}.${d.month}`,
      available,
      isToday: iso === todayIso,
      ariaLabel: `${he.weekdays[weekdayOf(d)]} ${d.day}.${d.month}${available ? '' : ` — ${he.booking.dayUnavailable}`}`,
    };
  });
  const slots = days?.find((d) => d.date === day)?.slots ?? [];
  return (
    <Dialog
      open
      onClose={onClose}
      title={tm.rescheduleTitle}
      footer={
        <>
          <Button variant="dark" loading={busy} disabled={!slot} onClick={() => void confirm()}>
            {tm.rescheduleConfirm}
          </Button>
          <Button variant="ghost" onClick={onClose}>
            {tm.keep}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <FormError message={error} />
        <DayStrip
          days={options}
          selected={day}
          onSelect={setDay}
          onPrev={() => setPage((p) => Math.max(0, p - 1))}
          onNext={() => setPage((p) => p + 1)}
          canPrev={page > 0}
          canNext={page < 26}
          label={he.booking.chooseDate}
        />
        {!days && <Skeleton className="h-24 w-full rounded-lg" />}
        {days && slots.length === 0 && (
          <p className="rounded-lg bg-paper p-3 text-muted">{he.booking.noSlotsDay}</p>
        )}
        {slots.length > 0 && (
          <TimeSlots
            columns={4}
            label={he.booking.chooseTime}
            slots={slots.map((s) => ({ key: String(s.startsAt), label: fmtTime(s.startsAt, tz) }))}
            selected={slot ? String(slot) : null}
            onSelect={(k) => setSlot(Number(k))}
          />
        )}
      </div>
    </Dialog>
  );
}
