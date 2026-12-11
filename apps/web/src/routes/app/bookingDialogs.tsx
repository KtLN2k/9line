import { formatDuration, formatPrice, hhmmToMinutes, parseIsoDate, wallTimeToUtc } from '@9line/shared';
import { he } from '@9line/shared/i18n';
import { CalendarClock } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { TimeSlots } from '../../components/calendar/SlotPicker';
import {
  type BookingStatus,
  Button,
  Dialog,
  ErrorState,
  Field,
  FormError,
  Input,
  Ltr,
  Select,
  Skeleton,
  StatusBadge,
  Textarea,
} from '../../components/ui';
import { ApiFailure, api } from '../../lib/api';
import { fmtDayMonth, fmtLongDate, fmtPhone, fmtTime, isoOf } from '../../lib/format';
import { useToast } from '../../lib/toast';
import { useLoad } from '../../lib/useLoad';
import { useIsNarrow } from '../../lib/useNarrow';
import { type BusinessBundle, bizPath } from './BusinessContext';
import type { OwnerService } from './editors';
import { ContactButtons, describeFailure, TimeSelect, Toggle } from './kit';

const td = he.app.bookingDetail;

export function localToUtc(iso: string, minute: number, tz: string): number | null {
  const d = parseIsoDate(iso);
  if (!d) return null;
  const r = wallTimeToUtc(d, minute, tz);
  return r.kind === 'nonexistent' ? r.nextValidUtcMs : r.utcMs;
}

interface BookingDetail {
  id: string;
  code: string;
  startsAt: number;
  endsAt: number;
  status: BookingStatus;
  source: 'online' | 'manual' | 'external';
  serviceId: string | null;
  serviceName: string;
  priceAgorot: number;
  durationMinutes: number;
  staffId: string | null;
  customerNote: string | null;
  customerId: string;
  customerName: string;
  customerPhone: string | null;
  customerEmail: string | null;
}

const EVENT_LABELS: Record<string, string> = {
  created: 'נקבע',
  rescheduled: 'הוזז',
  canceled: 'בוטל',
  completed: 'סומן כהושלם',
  no_show: 'סומן כלא הגיע',
};
const ACTOR_LABELS: Record<string, string> = {
  user: 'על ידי העסק',
  customer: 'על ידי הלקוח',
  system: 'אוטומטית',
};

/** Slot picker against the owner availability endpoint (lead time ignored, business hours respected). */
function SlotChooser({
  bundle,
  serviceId,
  date,
  excludeBookingId,
  value,
  onChange,
  refreshKey = 0,
  preferred,
  onPreferredMissing,
}: {
  bundle: BusinessBundle;
  serviceId: string;
  date: string;
  excludeBookingId?: string;
  value: number | null;
  onChange: (ms: number) => void;
  /** Changing it reloads the free times (e.g. after the chosen one was taken). */
  refreshKey?: number;
  /** A time chosen elsewhere (a calendar cell): selected once the free times arrive, if it is free. */
  preferred?: number | null;
  onPreferredMissing?: () => void;
}) {
  const tz = bundle.business.timezone;
  const qs = new URLSearchParams({ serviceId, date, ...(excludeBookingId ? { excludeBookingId } : {}) });
  const { data, loading, error } = useLoad(
    (signal) =>
      serviceId && date
        ? api<{ slots: { startsAt: number }[] }>(bizPath(bundle, `/availability?${qs}`), { signal })
        : Promise.resolve({ slots: [] }),
    [serviceId, date, excludeBookingId, refreshKey],
  );
  const [usedPreferred, setUsedPreferred] = useState(false);
  useEffect(() => {
    if (!data || usedPreferred || preferred == null) return;
    setUsedPreferred(true);
    if (data.slots.some((s) => s.startsAt === preferred)) onChange(preferred);
    else onPreferredMissing?.();
  }, [data, usedPreferred, preferred, onChange, onPreferredMissing]);
  if (!serviceId || !date) return null;
  if (loading) return <Skeleton className="h-24 w-full rounded-lg" />;
  if (error) return <p className="text-[14px] text-danger">{error.message}</p>;
  const now = Date.now();
  const slots = (data?.slots ?? []).filter((s) => s.startsAt > now - 15 * 60_000);
  if (slots.length === 0)
    return <p className="rounded-lg bg-paper p-3 text-[14px] text-muted">{he.booking.noSlotsDay}</p>;
  return (
    <TimeSlots
      columns={4}
      label={he.booking.chooseTime}
      slots={slots.map((s) => ({ key: String(s.startsAt), label: fmtTime(s.startsAt, tz) }))}
      selected={value ? String(value) : null}
      onSelect={(k) => onChange(Number(k))}
    />
  );
}

export function BookingDetailDialog({
  bundle,
  bookingId,
  onClose,
  onChanged,
}: {
  bundle: BusinessBundle;
  bookingId: string | null;
  onClose: () => void;
  onChanged: () => void;
}) {
  const toast = useToast();
  const narrow = useIsNarrow();
  const tz = bundle.business.timezone;
  const { data, loading, error, reload } = useLoad(
    (signal) =>
      bookingId
        ? api<{ booking: BookingDetail; events: { type: string; actorType: string; createdAt: number }[] }>(
            bizPath(bundle, `/bookings/${bookingId}`),
            { signal },
          )
        : Promise.resolve(null),
    [bundle.business.id, bookingId],
  );
  const [mode, setMode] = useState<'view' | 'cancel' | 'reschedule'>('view');
  const [date, setDate] = useState('');
  const [slot, setSlot] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: reset when another booking opens
  useEffect(() => {
    setMode('view');
    setSlot(null);
    setFormError(null);
  }, [bookingId]);

  const current = bookingId && data?.booking.id !== bookingId ? null : data;
  const b = current?.booking;
  const staffName =
    bundle.staff.length > 1 ? bundle.staff.find((s) => s.id === b?.staffId)?.displayName : undefined;
  async function setStatus(status: 'completed' | 'no_show' | 'canceled') {
    if (!b) return;
    setBusy(true);
    setFormError(null);
    try {
      await api(bizPath(bundle, `/bookings/${b.id}/status`), { method: 'POST', json: { status } });
      toast(status === 'canceled' ? he.manage.canceledDone : he.onboarding.saved);
      setMode('view');
      reload();
      onChanged();
    } catch (err) {
      setFormError(describeFailure(err).form);
    } finally {
      setBusy(false);
    }
  }
  async function reschedule() {
    if (!b || !slot) return;
    setBusy(true);
    setFormError(null);
    try {
      await api(bizPath(bundle, `/bookings/${b.id}/reschedule`), {
        method: 'POST',
        json: { startsAt: slot },
      });
      toast(he.manage.rescheduled);
      setMode('view');
      reload();
      onChanged();
    } catch (err) {
      setFormError(describeFailure(err).form);
    } finally {
      setBusy(false);
    }
  }

  const footer =
    b && mode === 'view' && b.status === 'confirmed' ? (
      <>
        {b.startsAt <= Date.now() + 60 * 60_000 && (
          <>
            <Button variant="primary" loading={busy} onClick={() => void setStatus('completed')}>
              {td.markCompleted}
            </Button>
            <Button variant="secondary" disabled={busy} onClick={() => void setStatus('no_show')}>
              {td.markNoShow}
            </Button>
          </>
        )}
        <Button
          variant="secondary"
          onClick={() => {
            setDate(isoOf(b.startsAt, tz));
            setSlot(null);
            setMode('reschedule');
          }}
        >
          <CalendarClock className="size-4" aria-hidden />
          {td.reschedule}
        </Button>
        <Button variant="danger" onClick={() => setMode('cancel')}>
          {td.cancel}
        </Button>
      </>
    ) : b && mode === 'cancel' ? (
      <>
        <Button variant="danger" loading={busy} onClick={() => void setStatus('canceled')}>
          {he.manage.cancelConfirm}
        </Button>
        <Button variant="ghost" onClick={() => setMode('view')}>
          {he.manage.keep}
        </Button>
      </>
    ) : b && mode === 'reschedule' ? (
      <>
        <Button variant="primary" loading={busy} disabled={!slot} onClick={() => void reschedule()}>
          {he.manage.rescheduleConfirm}
        </Button>
        <Button variant="ghost" onClick={() => setMode('view')}>
          {he.services.cancel}
        </Button>
      </>
    ) : b && (b.status === 'completed' || b.status === 'no_show') ? (
      <Button
        variant="ghost"
        loading={busy}
        onClick={() => void setStatus(b.status === 'completed' ? 'no_show' : 'completed')}
      >
        {b.status === 'completed' ? td.markNoShow : td.markCompleted}
      </Button>
    ) : undefined;

  return (
    <Dialog
      open={!!bookingId}
      onClose={onClose}
      title={td.title}
      variant={narrow ? 'sheet' : 'drawer'}
      footer={footer}
    >
      {loading && !b && <Skeleton className="h-48 w-full rounded-xl" />}
      {error && <ErrorState message={error.message} onRetry={reload} />}
      {b && (
        <div className="flex flex-col gap-5">
          <FormError message={formError} />
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2">
              <StatusBadge status={b.status} />
              <span className="text-[13px] text-muted">
                {td.sources[b.source]} · <Ltr>#{b.code}</Ltr>
              </span>
            </div>
            <p className="text-[20px] font-extrabold">{b.serviceName}</p>
            <p className="text-[16px]">
              {fmtLongDate(b.startsAt, tz)} ·{' '}
              <Ltr>{`${fmtTime(b.startsAt, tz)}–${fmtTime(b.endsAt, tz)}`}</Ltr>
            </p>
            <p className="text-[15px] text-muted">
              {formatDuration(b.durationMinutes)} · {formatPrice(b.priceAgorot)}
              {staffName && ` · ${staffName}`}
            </p>
          </div>
          <ContactButtons phone={b.customerPhone} />
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 rounded-xl bg-paper p-3 text-[15px]">
            <dt className="text-muted">{td.customer}</dt>
            <dd className="font-bold">
              <Link
                to={`/app/customers?c=${b.customerId}`}
                className="underline decoration-accent decoration-2 underline-offset-4 hover:decoration-ink"
              >
                {b.customerName}
              </Link>
            </dd>
            {b.customerPhone && (
              <>
                <dt className="text-muted">{td.phone}</dt>
                <dd>
                  <Ltr className="font-bold">{fmtPhone(b.customerPhone)}</Ltr>
                </dd>
              </>
            )}
            {b.customerEmail && (
              <>
                <dt className="text-muted">{td.email}</dt>
                <dd>
                  <Ltr className="break-all">{b.customerEmail}</Ltr>
                </dd>
              </>
            )}
            {b.customerNote && (
              <>
                <dt className="text-muted">{td.note}</dt>
                <dd className="whitespace-pre-wrap">{b.customerNote}</dd>
              </>
            )}
          </dl>
          {mode === 'cancel' && (
            <div role="alert" className="rounded-xl border border-danger/30 p-3">
              <p className="font-bold">{he.manage.cancelConfirmTitle}</p>
              <p className="text-[14px] text-muted">{he.manage.cancelConfirmBody}</p>
            </div>
          )}
          {mode === 'reschedule' && b.serviceId && (
            <div className="flex flex-col gap-3">
              <Field label={he.app.manual.date}>
                {({ id }) => (
                  <Input
                    id={id}
                    type="date"
                    dir="ltr"
                    value={date}
                    onChange={(e) => {
                      setDate(e.target.value);
                      setSlot(null);
                    }}
                  />
                )}
              </Field>
              <SlotChooser
                bundle={bundle}
                serviceId={b.serviceId}
                date={date}
                excludeBookingId={b.id}
                value={slot}
                onChange={setSlot}
              />
            </div>
          )}
          {current && current.events.length > 0 && (
            <div>
              <h3 className="mb-2 text-[14px] font-bold">{td.history}</h3>
              <ol className="flex flex-col gap-1.5 border-s-2 border-line ps-3 text-[14px]">
                {current.events.map((e) => (
                  <li key={`${e.type}-${e.createdAt}`}>
                    <span className="font-bold">{EVENT_LABELS[e.type] ?? e.type}</span>{' '}
                    {ACTOR_LABELS[e.actorType] ?? ''}
                    <span className="text-muted">
                      {' '}
                      · {fmtLongDate(e.createdAt, tz)} <Ltr>{fmtTime(e.createdAt, tz)}</Ltr>
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>
      )}
    </Dialog>
  );
}

export function NewBookingDialog({
  bundle,
  open,
  onClose,
  onCreated,
  initial,
}: {
  bundle: BusinessBundle;
  open: boolean;
  onClose: () => void;
  /** Called with the new booking's id once the server has saved it. */
  onCreated: (id: string) => void;
  initial?: { date?: string; minute?: number; customer?: { id: string; name: string } };
}) {
  const toast = useToast();
  const tz = bundle.business.timezone;
  const tm = he.app.manual;
  const services = useLoad(
    (signal) =>
      open
        ? api<{ services: OwnerService[] }>(bizPath(bundle, '/services'), { signal })
        : Promise.resolve(null),
    [open],
  );
  const [v, setV] = useState({
    serviceId: '',
    date: initial?.date ?? isoOf(Date.now(), tz),
    name: '',
    phone: '',
    note: '',
    outside: false,
    time:
      initial?.minute != null
        ? `${String(Math.floor(initial.minute / 60)).padStart(2, '0')}:${String(initial.minute % 60).padStart(2, '0')}`
        : '',
  });
  const [slot, setSlot] = useState<number | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const narrow = useIsNarrow();
  // A time picked on the calendar grid: preselected once the free times for that day load.
  const preferred =
    initial?.date && initial.minute != null ? localToUtc(initial.date, initial.minute, tz) : null;
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const active = (services.data?.services ?? []).filter((s) => s.isActive);
  const serviceId = v.serviceId || active[0]?.id || '';

  async function submit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    let startsAt = slot;
    if (v.outside) {
      const m = hhmmToMinutes(v.time || '10:00');
      startsAt = m == null || m % 5 ? null : localToUtc(v.date, m, tz);
      if (startsAt == null) {
        setErrors({ time: 'נא לבחור שעה בכפולות של 5 דקות.' });
        return;
      }
    }
    if (!startsAt) {
      setFormError(tm.chooseTime);
      return;
    }
    if (!initial?.customer && (v.name.trim().length < 2 || !v.phone.trim())) {
      setErrors({
        name: v.name.trim().length < 2 ? he.booking.errors.name : '',
        phone: !v.phone.trim() ? he.booking.errors.phone : '',
      });
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      const res = await api<{ id: string }>(bizPath(bundle, '/bookings'), {
        method: 'POST',
        json: {
          serviceId,
          startsAt,
          customerId: initial?.customer?.id ?? null,
          name: initial?.customer ? null : v.name,
          phone: initial?.customer ? null : v.phone,
          note: v.note,
          allowOutsideHours: v.outside,
        },
      });
      // Confirmed only after the server answered.
      toast(tm.created(`${fmtDayMonth(startsAt, tz)} ${fmtTime(startsAt, tz)}`));
      onCreated(res.id);
      onClose();
    } catch (err) {
      if (err instanceof ApiFailure && err.code === 'SLOT_TAKEN') {
        // Someone took the time meanwhile: fresh times, everything else stays as typed.
        setSlot(null);
        setRefreshKey((k) => k + 1);
        setErrors({});
        setFormError(tm.slotTaken);
        return;
      }
      const d = describeFailure(err);
      setErrors(d.fields);
      setFormError(d.form);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={tm.title}
      variant={narrow ? 'sheet' : 'drawer'}
      footer={
        <>
          <Button type="submit" form="new-booking" variant="primary" loading={busy}>
            {tm.create}
          </Button>
          <Button variant="ghost" onClick={onClose}>
            {he.services.cancel}
          </Button>
        </>
      }
    >
      {services.loading && <Skeleton className="h-40 w-full rounded-xl" />}
      {services.data && active.length === 0 && <p className="text-[15px]">{he.services.emptyBody}</p>}
      {active.length > 0 && (
        <form id="new-booking" onSubmit={submit} noValidate className="flex flex-col gap-4">
          <FormError message={formError} />
          <Field label={tm.service}>
            {({ id }) => (
              <Select
                id={id}
                value={serviceId}
                onChange={(e) => {
                  setV({ ...v, serviceId: e.target.value });
                  setSlot(null);
                }}
              >
                {active.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} · {s.durationMinutes} דק׳ · {formatPrice(s.priceAgorot)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          {initial?.customer ? (
            <p className="rounded-lg bg-paper p-3 text-[15px]">
              {td.customer}: <strong>{initial.customer.name}</strong>
            </p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={tm.customerName} error={errors.name || null}>
                {({ id, describedBy, invalid }) => (
                  <Input
                    id={id}
                    aria-describedby={describedBy}
                    aria-invalid={invalid}
                    autoComplete="off"
                    value={v.name}
                    onChange={(e) => setV({ ...v, name: e.target.value })}
                  />
                )}
              </Field>
              <Field label={tm.customerPhone} error={errors.phone || null}>
                {({ id, describedBy, invalid }) => (
                  <Input
                    id={id}
                    aria-describedby={describedBy}
                    aria-invalid={invalid}
                    type="tel"
                    inputMode="tel"
                    dir="ltr"
                    autoComplete="off"
                    value={v.phone}
                    onChange={(e) => setV({ ...v, phone: e.target.value })}
                  />
                )}
              </Field>
            </div>
          )}
          <Field label={tm.date}>
            {({ id }) => (
              <Input
                id={id}
                type="date"
                dir="ltr"
                value={v.date}
                onChange={(e) => {
                  setV({ ...v, date: e.target.value });
                  setSlot(null);
                }}
              />
            )}
          </Field>
          <Toggle
            checked={v.outside}
            onChange={(x) => setV({ ...v, outside: x })}
            label="שעה ידנית (גם מחוץ לשעות הפעילות)"
            hint="תור שחופף לתור אחר או לחסימה ייחסם בכל מקרה."
          />
          {v.outside ? (
            <Field label={tm.time} error={errors.time}>
              {({ id, describedBy, invalid }) => (
                <TimeSelect
                  id={id}
                  aria-describedby={describedBy}
                  aria-invalid={invalid}
                  step={5}
                  className="w-full"
                  value={v.time || '10:00'}
                  onChange={(val) => setV({ ...v, time: val })}
                />
              )}
            </Field>
          ) : (
            <div className="flex flex-col gap-1.5">
              <span className="text-[14px] font-bold">{tm.time}</span>
              <SlotChooser
                bundle={bundle}
                serviceId={serviceId}
                date={v.date}
                value={slot}
                onChange={setSlot}
                refreshKey={refreshKey}
                preferred={v.date === initial?.date ? preferred : null}
                onPreferredMissing={() => setV((x) => ({ ...x, outside: true }))}
              />
            </div>
          )}
          <Field label={td.note} optional>
            {({ id }) => (
              <Textarea
                id={id}
                rows={2}
                maxLength={300}
                value={v.note}
                onChange={(e) => setV({ ...v, note: e.target.value })}
              />
            )}
          </Field>
        </form>
      )}
    </Dialog>
  );
}

export function BlockDialog({
  bundle,
  open,
  onClose,
  onCreated,
  initialDate,
}: {
  bundle: BusinessBundle;
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
  initialDate?: string;
}) {
  const toast = useToast();
  const tz = bundle.business.timezone;
  const tb = he.app.block;
  const [v, setV] = useState({
    date: initialDate ?? isoOf(Date.now(), tz),
    from: '12:00',
    to: '13:00',
    reason: '',
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    const f = hhmmToMinutes(v.from);
    const t = v.to === '24:00' ? 1440 : hhmmToMinutes(v.to);
    if (f == null || t == null || t <= f || f % 5 || t % 5) {
      setFormError(he.availability.invalidRange);
      return;
    }
    const startsAt = localToUtc(v.date, f, tz);
    const endsAt = localToUtc(v.date, t, tz);
    if (!startsAt || !endsAt) return;
    setBusy(true);
    setFormError(null);
    try {
      await api(bizPath(bundle, '/blocks'), { method: 'POST', json: { startsAt, endsAt, reason: v.reason } });
      toast('הזמן נחסם');
      onCreated();
      onClose();
    } catch (err) {
      const d = describeFailure(err);
      setFormError(d.form === he.errors.CONFLICT ? 'יש תור בזמן הזה. הזיזו או בטלו אותו קודם.' : d.form);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={tb.title}
      size="sm"
      footer={
        <>
          <Button type="submit" form="block-form" variant="primary" loading={busy}>
            {tb.create}
          </Button>
          <Button variant="ghost" onClick={onClose}>
            {he.services.cancel}
          </Button>
        </>
      }
    >
      <form id="block-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        <FormError message={formError} />
        <Field label={he.app.manual.date}>
          {({ id }) => (
            <Input
              id={id}
              type="date"
              dir="ltr"
              value={v.date}
              onChange={(e) => setV({ ...v, date: e.target.value })}
            />
          )}
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={tb.from}>
            {({ id }) => (
              <TimeSelect
                id={id}
                className="w-full"
                value={v.from}
                onChange={(val) => setV({ ...v, from: val })}
              />
            )}
          </Field>
          <Field label={tb.to}>
            {({ id }) => (
              <TimeSelect
                id={id}
                className="w-full"
                allowEndOfDay
                value={v.to}
                onChange={(val) => setV({ ...v, to: val })}
              />
            )}
          </Field>
        </div>
        <Field label={tb.reason}>
          {({ id }) => (
            <Input
              id={id}
              maxLength={120}
              value={v.reason}
              onChange={(e) => setV({ ...v, reason: e.target.value })}
            />
          )}
        </Field>
      </form>
    </Dialog>
  );
}
