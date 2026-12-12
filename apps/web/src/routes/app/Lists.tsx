import { formatPrice } from '@9line/shared';
import { he } from '@9line/shared/i18n';
import {
  AlarmClock,
  Bell,
  CalendarClock,
  CalendarPlus,
  CalendarX,
  Hourglass,
  Link2Off,
  Mail,
  Search,
  TriangleAlert,
  Users,
} from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import {
  type BookingStatus,
  Button,
  buttonClass,
  Dialog,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Ltr,
  Select,
  Skeleton,
  StatusBadge,
  Textarea,
} from '../../components/ui';
import { api } from '../../lib/api';
import { fmtLongDate, fmtPhone, fmtShortDate, fmtTime } from '../../lib/format';
import { useToast } from '../../lib/toast';
import { useLoad } from '../../lib/useLoad';
import { useIsNarrow } from '../../lib/useNarrow';
import { useTitle } from '../../lib/useTitle';
import { bizPath, useBusiness } from './BusinessContext';
import { BookingDetailDialog, NewBookingDialog } from './bookingDialogs';
import { ContactButtons, describeFailure, PageHeader } from './kit';

function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** A soft, stable colour per name for avatar chips. */
const AVATAR_TONES = [
  'bg-accent-soft text-accent-ink',
  'bg-pink-soft text-pink',
  'bg-[#e7f6ee] text-success',
  'bg-[#fff1dc] text-warning',
];
export function avatarTone(name: string) {
  let h = 0;
  for (const ch of name) h = (h * 31 + (ch.codePointAt(0) ?? 0)) >>> 0;
  return AVATAR_TONES[h % AVATAR_TONES.length];
}

function SearchBox({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
}) {
  return (
    <div className="relative min-w-0 flex-1 sm:max-w-sm">
      <Search
        className="pointer-events-none absolute start-4 top-1/2 size-[18px] -translate-y-1/2 text-muted"
        aria-hidden
      />
      <Input
        type="search"
        aria-label={label}
        placeholder={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="!rounded-full border-transparent bg-white ps-11 shadow-card"
      />
    </div>
  );
}

// ───────────── Bookings ─────────────
interface BookingRow {
  id: string;
  code: string;
  startsAt: number;
  endsAt: number;
  status: BookingStatus;
  source: string;
  serviceName: string;
  priceAgorot: number;
  customerName: string;
  customerPhone: string | null;
}

export function BookingsPage() {
  const { bundle } = useBusiness();
  useTitle(`${he.app.nav.bookings} · 9line`);
  const tz = bundle.business.timezone;
  const [scope, setScope] = useState<'upcoming' | 'past' | 'all'>('upcoming');
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const dq = useDebounced(q);
  const [pages, setPages] = useState(1);
  const qs = new URLSearchParams({ scope, ...(status ? { status } : {}), ...(dq ? { q: dq } : {}) });
  const { data, error, loading, reload } = useLoad(
    async (signal) => {
      const out: BookingRow[] = [];
      for (let p = 0; p < pages; p++) {
        const r = await api<{ bookings: BookingRow[] }>(bizPath(bundle, `/bookings?${qs}&offset=${p * 50}`), {
          signal,
        });
        out.push(...r.bookings);
        if (r.bookings.length < 50) break;
      }
      return out;
    },
    [scope, status, dq, pages],
  );
  // Calendar links and phone notifications also open the booking when this page is already visible.
  const [params, setParams] = useSearchParams();
  const open = params.get('booking');
  const setOpen = (bookingId: string | null) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (bookingId) next.set('booking', bookingId);
        else next.delete('booking');
        return next;
      },
      { replace: true },
    );
  const [creating, setCreating] = useState(false);

  return (
    <>
      <PageHeader
        title={he.app.nav.bookings}
        actions={
          <Button variant="primary" onClick={() => setCreating(true)}>
            <CalendarPlus className="size-5" aria-hidden />
            {he.app.newBooking}
          </Button>
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <fieldset className="flex rounded-full bg-white p-1 shadow-card">
          <legend className="sr-only">טווח</legend>
          {(['upcoming', 'past', 'all'] as const).map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={scope === s}
              onClick={() => {
                setScope(s);
                setPages(1);
              }}
              className={`min-h-10 rounded-full px-4 text-[14px] font-bold transition-colors duration-[var(--duration-fast)] ${scope === s ? 'bg-accent text-white shadow-cta' : 'text-ink/70 hover:bg-accent-soft'}`}
            >
              {he.app.filters[s]}
            </button>
          ))}
        </fieldset>
        <label htmlFor="bk-status" className="sr-only">
          {he.app.filters.status}
        </label>
        <Select
          id="bk-status"
          className="!min-h-11 w-auto"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="">{he.app.filters.all}</option>
          <option value="confirmed">מאושרים</option>
          <option value="completed">הושלמו</option>
          <option value="canceled">בוטלו</option>
          <option value="no_show">לא הגיעו</option>
        </Select>
        <SearchBox value={q} onChange={setQ} label={he.app.filters.search} />
      </div>
      {error && <ErrorState message={error.message} onRetry={reload} />}
      {loading && !data && <Skeleton className="h-64 w-full rounded-[var(--radius-card)]" />}
      {data && data.length === 0 && <EmptyState title={he.app.emptyTitle} body={he.app.emptyBody} />}
      {data && data.length > 0 && (
        <div className="overflow-hidden rounded-[var(--radius-card)] border border-line/70 bg-white shadow-card">
          <table className="w-full text-start text-[15px]">
            <caption className="sr-only">{he.app.nav.bookings}</caption>
            <thead className="hidden border-b border-line bg-paper text-[13px] text-muted sm:table-header-group">
              <tr>
                <th scope="col" className="p-3 text-start font-bold">
                  מתי
                </th>
                <th scope="col" className="p-3 text-start font-bold">
                  {he.app.bookingDetail.customer}
                </th>
                <th scope="col" className="p-3 text-start font-bold">
                  שירות
                </th>
                <th scope="col" className="p-3 text-start font-bold">
                  סטטוס
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {data.map((b) => (
                <tr
                  key={b.id}
                  className="tap relative flex cursor-pointer flex-wrap items-center gap-x-3 p-3 hover:bg-paper sm:table-row sm:p-0"
                >
                  <td className="w-full sm:w-auto sm:p-3">
                    {/* The button covers the whole row, so any part of it opens the booking. */}
                    <button
                      type="button"
                      onClick={() => setOpen(b.id)}
                      className="text-start font-bold underline-offset-4 after:absolute after:inset-0 after:content-[''] hover:underline"
                    >
                      {fmtShortDate(b.startsAt, tz)} · <Ltr>{fmtTime(b.startsAt, tz)}</Ltr>
                    </button>
                  </td>
                  <td className="sm:p-3">
                    <span className="font-bold sm:font-medium">{b.customerName}</span>
                    {b.customerPhone && (
                      <Ltr className="block text-[13px] text-muted">{fmtPhone(b.customerPhone)}</Ltr>
                    )}
                  </td>
                  <td className="text-muted sm:p-3 sm:text-ink">
                    {b.serviceName}{' '}
                    <span className="text-[13px] text-muted">· {formatPrice(b.priceAgorot)}</span>
                  </td>
                  <td className="sm:p-3">
                    <StatusBadge status={b.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {data.length >= pages * 50 && (
            <div className="border-t border-line p-3 text-center">
              <Button variant="ghost" loading={loading} onClick={() => setPages((p) => p + 1)}>
                טעינת עוד
              </Button>
            </div>
          )}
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

// ───────────── Customers ─────────────
interface CustomerRow {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  visits: number;
  lastVisit: number | null;
  nextVisit: number | null;
}

type CustomerFilter = 'all' | 'upcoming' | 'recent' | 'inactive';

export function CustomersPage() {
  const { bundle } = useBusiness();
  const tc = he.app.customers;
  useTitle(`${tc.title} · 9line`);
  const tz = bundle.business.timezone;
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<CustomerFilter>('all');
  const dq = useDebounced(q);
  const { data, error, loading, reload } = useLoad(
    (signal) =>
      api<{ customers: CustomerRow[] }>(
        bizPath(bundle, `/customers?q=${encodeURIComponent(dq)}&f=${filter}`),
        { signal },
      ),
    [dq, filter],
  );
  const openId = params.get('c');
  const setOpen = (id: string | null) => {
    const p = new URLSearchParams(params);
    if (id) p.set('c', id);
    else p.delete('c');
    setParams(p, { replace: true });
  };
  return (
    <>
      <PageHeader title={tc.title} />
      <div className="mb-4 flex flex-col gap-3">
        <SearchBox value={q} onChange={setQ} label="חיפוש לפי שם, טלפון או אימייל" />
        <fieldset className="flex flex-wrap gap-2">
          <legend className="sr-only">{tc.filterLabel}</legend>
          {(Object.keys(tc.filters) as CustomerFilter[]).map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filter === f}
              onClick={() => setFilter(f)}
              className={`press min-h-10 rounded-full border px-4 text-[14px] font-bold transition-colors duration-[var(--duration-fast)] ${
                filter === f
                  ? 'border-accent bg-accent text-white shadow-cta'
                  : 'border-transparent bg-white text-ink/80 shadow-card hover:bg-accent-soft'
              }`}
            >
              {tc.filters[f]}
            </button>
          ))}
        </fieldset>
      </div>
      {error && <ErrorState message={error.message} onRetry={reload} />}
      {loading && !data && <Skeleton className="h-64 w-full rounded-[var(--radius-card)]" />}
      {data && data.customers.length === 0 && (
        <EmptyState
          title={dq || filter !== 'all' ? 'לא נמצאו לקוחות' : tc.empty}
          body={dq || filter !== 'all' ? undefined : tc.emptyBody}
          icon={<Users className="size-6" aria-hidden />}
        />
      )}
      {data && data.customers.length > 0 && (
        <ul className="flex flex-col gap-2.5">
          {data.customers.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => setOpen(c.id)}
                className="tap flex w-full flex-wrap items-center gap-x-4 gap-y-1 rounded-[1.25rem] bg-white p-3.5 text-start shadow-card hover:bg-accent-soft/50 sm:p-4"
              >
                <span
                  className={`flex size-11 shrink-0 items-center justify-center rounded-2xl text-[17px] font-extrabold ${avatarTone(c.name)}`}
                  aria-hidden
                >
                  {c.name.slice(0, 1)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-bold">{c.name}</span>
                  {c.phone && <Ltr className="block text-[13px] text-muted">{fmtPhone(c.phone)}</Ltr>}
                </span>
                <span className="flex flex-col items-end gap-0.5 text-[13px] text-muted max-sm:w-full max-sm:flex-row max-sm:flex-wrap max-sm:gap-x-2 max-sm:ps-14">
                  {c.nextVisit && (
                    <span className="font-bold text-ink">
                      {tc.nextVisit}: {fmtShortDate(c.nextVisit, tz)} <Ltr>{fmtTime(c.nextVisit, tz)}</Ltr>
                    </span>
                  )}
                  <span>
                    {tc.visits(c.visits)}
                    {c.lastVisit && ` · ${tc.lastVisit} ${fmtShortDate(c.lastVisit, tz)}`}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {data && data.customers.length > 0 && <p className="mt-3 text-[13px] text-muted">{tc.dedupe}</p>}
      <CustomerDrawer customerId={openId} onClose={() => setOpen(null)} />
    </>
  );
}

function CustomerDrawer({ customerId, onClose }: { customerId: string | null; onClose: () => void }) {
  const { bundle } = useBusiness();
  const toast = useToast();
  const tz = bundle.business.timezone;
  const { data, loading, error, reload } = useLoad(
    (signal) =>
      customerId
        ? api<{
            customer: {
              id: string;
              name: string;
              phone: string | null;
              email: string | null;
              notes: string | null;
            };
            bookings: {
              id: string;
              startsAt: number;
              endsAt: number;
              status: BookingStatus;
              serviceName: string;
              priceAgorot: number;
            }[];
          }>(bizPath(bundle, `/customers/${customerId}`), { signal })
        : Promise.resolve(null),
    [customerId],
  );
  const [notes, setNotes] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [booking, setBooking] = useState(false);
  const [openBooking, setOpenBooking] = useState<string | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset the draft when another customer opens
  useEffect(() => setNotes(null), [customerId]);
  const c = data?.customer;
  async function saveNotes(e: FormEvent) {
    e.preventDefault();
    if (!c) return;
    setBusy(true);
    try {
      await api(bizPath(bundle, `/customers/${c.id}/notes`), {
        method: 'PATCH',
        json: { notes: notes ?? c.notes ?? '' },
      });
      toast(he.onboarding.saved);
      reload();
    } catch (err) {
      toast(describeFailure(err).form, 'error');
    } finally {
      setBusy(false);
    }
  }
  const tc = he.app.customers;
  const narrow = useIsNarrow();
  const now = Date.now();
  const list = data?.bookings ?? [];
  const next = [...list].reverse().find((b) => b.status === 'confirmed' && b.startsAt >= now);
  const past = list.filter((b) => b.startsAt < now && (b.status === 'confirmed' || b.status === 'completed'));
  const last = past[0];
  const missed = list.filter((b) => b.status === 'canceled' || b.status === 'no_show').length;
  return (
    <Dialog
      open={!!customerId}
      onClose={onClose}
      title={c?.name ?? tc.title}
      variant={narrow ? 'sheet' : 'drawer'}
    >
      {loading && !c && <Skeleton className="h-48 w-full rounded-xl" />}
      {error && <ErrorState message={error.message} onRetry={reload} />}
      {c && (
        <div className="flex flex-col gap-5">
          <div className="flex flex-wrap gap-2">
            <ContactButtons phone={c.phone} />
            {c.email && (
              <a href={`mailto:${c.email}`} className={buttonClass('secondary')}>
                <Mail className="size-4" aria-hidden />
                אימייל
              </a>
            )}
            <Button variant="primary" onClick={() => setBooking(true)}>
              <CalendarPlus className="size-4" aria-hidden />
              {he.app.newBooking}
            </Button>
          </div>
          <dl className="grid grid-cols-2 gap-2">
            <div className="rounded-xl bg-paper p-3">
              <dt className="text-[13px] text-muted">{tc.nextVisit}</dt>
              <dd className="font-bold">
                {next ? (
                  <button
                    type="button"
                    onClick={() => setOpenBooking(next.id)}
                    className="text-start underline decoration-accent decoration-2 underline-offset-4"
                  >
                    {fmtShortDate(next.startsAt, tz)} <Ltr>{fmtTime(next.startsAt, tz)}</Ltr>
                  </button>
                ) : (
                  tc.none
                )}
              </dd>
            </div>
            <div className="rounded-xl bg-paper p-3">
              <dt className="text-[13px] text-muted">{tc.lastVisit}</dt>
              <dd className="font-bold">{last ? fmtShortDate(last.startsAt, tz) : tc.noneYet}</dd>
            </div>
            <div className="rounded-xl bg-paper p-3">
              <dt className="text-[13px] text-muted">{tc.visitsLabel}</dt>
              <dd className="font-bold tabular-nums">{past.length}</dd>
            </div>
            <div className="rounded-xl bg-paper p-3">
              <dt className="text-[13px] text-muted">{tc.missed}</dt>
              <dd className="font-bold tabular-nums">{missed}</dd>
            </div>
          </dl>
          {(c.phone || c.email) && (
            <p className="text-[14px] text-muted">
              {c.phone && <Ltr>{fmtPhone(c.phone)}</Ltr>}
              {c.phone && c.email && ' · '}
              {c.email && <Ltr className="break-all">{c.email}</Ltr>}
            </p>
          )}
          <form onSubmit={saveNotes} className="flex flex-col gap-2">
            <Field label={tc.notes} hint={tc.notesHint}>
              {({ id, describedBy }) => (
                <Textarea
                  id={id}
                  aria-describedby={describedBy}
                  rows={3}
                  maxLength={2000}
                  value={notes ?? c.notes ?? ''}
                  onChange={(e) => setNotes(e.target.value)}
                />
              )}
            </Field>
            <div>
              <Button type="submit" size="sm" variant="secondary" loading={busy} disabled={notes === null}>
                {he.services.save}
              </Button>
            </div>
          </form>
          <div>
            <h3 className="mb-2 text-[15px] font-bold">{he.app.customers.history}</h3>
            {data.bookings.length === 0 ? (
              <p className="text-[14px] text-muted">אין תורים.</p>
            ) : (
              <ul className="divide-y divide-line rounded-xl border border-line">
                {data.bookings.map((b) => (
                  <li key={b.id}>
                    <button
                      type="button"
                      onClick={() => setOpenBooking(b.id)}
                      className="tap flex w-full items-center gap-3 p-3 text-start hover:bg-paper"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block font-bold">{b.serviceName}</span>
                        <span className="block text-[13px] text-muted">
                          {fmtLongDate(b.startsAt, tz)} · <Ltr>{fmtTime(b.startsAt, tz)}</Ltr>
                          {b.priceAgorot > 0 && ` · ${formatPrice(b.priceAgorot)}`}
                        </span>
                      </span>
                      <StatusBadge status={b.status} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
      {booking && c && (
        <NewBookingDialog
          bundle={bundle}
          open
          initial={{ customer: { id: c.id, name: c.name } }}
          onClose={() => setBooking(false)}
          onCreated={reload}
        />
      )}
      <BookingDetailDialog
        bundle={bundle}
        bookingId={openBooking}
        onClose={() => setOpenBooking(null)}
        onChanged={reload}
      />
    </Dialog>
  );
}

// ───────────── Notifications ─────────────
interface NotificationRow {
  id: string;
  type: string;
  title: string;
  bookingId: string | null;
  readAt: number | null;
  createdAt: number;
  startsAt: number | null;
  serviceName: string | null;
  customerName: string | null;
}

const CALENDAR_ALERTS: Record<string, string> = {
  calendar_reconnect: he.notifications.calendarReconnectBody,
  calendar_sync_failed: he.notifications.calendarSyncFailedBody,
};

function NotificationIcon({ type }: { type: string }) {
  const map: Record<string, [typeof Bell, string]> = {
    booking_created: [CalendarPlus, 'bg-accent-soft text-accent-ink'],
    booking_rescheduled: [CalendarClock, 'bg-pink-soft text-pink'],
    booking_canceled: [CalendarX, 'bg-paper text-muted'],
    booking_upcoming: [AlarmClock, 'bg-accent text-white'],
    booking_requested: [Hourglass, 'bg-[#fdf1dc] text-[#8a5a00]'],
    calendar_reconnect: [Link2Off, 'bg-danger/10 text-danger'],
    calendar_sync_failed: [TriangleAlert, 'bg-warning/10 text-warning'],
  };
  const [Icon, tone] = map[type] ?? [Bell, 'bg-paper text-ink'];
  return (
    <span aria-hidden className={`grid size-11 shrink-0 place-items-center rounded-2xl ${tone}`}>
      <Icon className="size-5" />
    </span>
  );
}

export function NotificationsPage() {
  const { bundle } = useBusiness();
  const navigate = useNavigate();
  const tn = he.notifications;
  useTitle(`${tn.title} · 9line`);
  const tz = bundle.business.timezone;
  const { data, error, loading, reload, setData } = useLoad(
    (signal) =>
      api<{ notifications: NotificationRow[]; unread: number }>(bizPath(bundle, '/notifications'), {
        signal,
      }),
    [bundle.business.id],
  );
  const [open, setOpen] = useState<string | null>(null);
  async function markAllRead() {
    await api(bizPath(bundle, '/notifications/read'), { method: 'POST' }).catch(() => {});
    window.dispatchEvent(new Event('9line:notifications-read'));
    reload();
  }
  function openItem(n: NotificationRow) {
    if (!n.readAt) {
      // Shown as read at once; the server call only has to land eventually.
      setData(
        (d) =>
          d && {
            unread: Math.max(0, d.unread - 1),
            notifications: d.notifications.map((x) => (x.id === n.id ? { ...x, readAt: Date.now() } : x)),
          },
      );
      void api(bizPath(bundle, `/notifications/${n.id}/read`), { method: 'POST' })
        .catch(() => {})
        .then(() => window.dispatchEvent(new Event('9line:notifications-read')));
    }
    if (n.type in CALENDAR_ALERTS) navigate('/app/integrations');
    // A request is answered from the home screen's panel, where approve and decline sit.
    else if (n.type === 'booking_requested') navigate('/app');
    else if (n.bookingId) setOpen(n.bookingId);
  }
  return (
    <>
      <PageHeader
        title={tn.title}
        actions={
          data && data.unread > 0 ? (
            <Button variant="secondary" onClick={() => void markAllRead()}>
              {tn.markRead}
            </Button>
          ) : undefined
        }
      />
      {error && <ErrorState message={error.message} onRetry={reload} />}
      {loading && !data && <Skeleton className="h-64 w-full rounded-[var(--radius-card)]" />}
      {data && data.notifications.length === 0 && (
        <EmptyState title={tn.empty} body={tn.emptyBody} icon={<Bell className="size-6" aria-hidden />} />
      )}
      {data && data.notifications.length > 0 && (
        <ul className="flex flex-col gap-2.5">
          {data.notifications.map((n) => {
            const alert = CALENDAR_ALERTS[n.type];
            const actionable = Boolean(alert || n.bookingId || n.type === 'booking_requested');
            return (
              <li key={n.id}>
                <button
                  type="button"
                  disabled={!actionable}
                  onClick={() => openItem(n)}
                  className={`tap flex w-full items-start gap-3 rounded-[1.25rem] p-3.5 text-start shadow-card enabled:hover:bg-accent-soft/60 sm:p-4 ${n.readAt ? 'bg-white' : 'bg-white ring-2 ring-accent/25'}`}
                >
                  <NotificationIcon type={n.type} />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1 font-bold">
                      {n.title}
                      {!n.readAt && (
                        <span className="rounded-full bg-cta px-1.5 text-[11px] leading-5 text-on-cta">
                          {tn.unreadOnly}
                        </span>
                      )}
                    </span>
                    {alert && (
                      <span className="block text-[14px] text-muted">
                        {alert}{' '}
                        <span className="font-semibold text-ink underline">{tn.openIntegrations}</span>
                      </span>
                    )}
                    {n.customerName && (
                      <span className="block text-[14px] text-muted">
                        {n.customerName} · {n.serviceName}
                        {n.startsAt && (
                          <>
                            {' '}
                            · {fmtShortDate(n.startsAt, tz)} <Ltr>{fmtTime(n.startsAt, tz)}</Ltr>
                          </>
                        )}
                      </span>
                    )}
                    <span className="mt-1 block text-[12px] text-muted sm:hidden">
                      {fmtShortDate(n.createdAt, tz)} <Ltr>{fmtTime(n.createdAt, tz)}</Ltr>
                    </span>
                  </span>
                  <span className="hidden shrink-0 text-[12px] text-muted sm:block">
                    {fmtShortDate(n.createdAt, tz)} <Ltr>{fmtTime(n.createdAt, tz)}</Ltr>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-4 text-[13px] text-muted">
        התראות באימייל נשלחות רק כשספק אימייל מוגדר בשרת. ניתן לשנות העדפות ב
        <Link to="/app/settings" className="underline">
          הגדרות
        </Link>
        .
      </p>
      <BookingDetailDialog
        bundle={bundle}
        bookingId={open}
        onClose={() => setOpen(null)}
        onChanged={reload}
      />
    </>
  );
}
