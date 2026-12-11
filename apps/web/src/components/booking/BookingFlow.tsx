import {
  addDays,
  addOnCandidates,
  CustomerContactInput,
  fieldErrors,
  formatPrice,
  getZonedParts,
  type LocalDate,
  type PublicBusiness,
  parseIsoDate,
  toIsoDate,
  weekdayOf,
} from '@9line/shared';
import { he } from '@9line/shared/i18n';
import { CalendarPlus, Check, Copy, Download, Info, Link2 } from 'lucide-react';
import { type CSSProperties, type FormEvent, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ApiFailure } from '../../lib/api';
import { fmtLongDate, fmtMinutes, fmtTime, fmtWindow } from '../../lib/format';
import { siteOrigin } from '../../lib/native';
import { AdSlot } from '../AdSlot';
import { Heading } from '../business/heading';
import { DayStrip, TimeSlots } from '../calendar/SlotPicker';
import { Button, buttonClass, Field, FormError, Input, Ltr, Skeleton, Textarea } from '../ui';
import { ChevronBack } from '../ui/DirIcons';
import { AddOnPicker } from './AddOnPicker';
import { bookingBackend, type CreatedBooking, type DaySlots, pickServices } from './backend';

const tb = he.booking;
type Step = 'service' | 'staff' | 'time' | 'details' | 'confirm' | 'success';

type Created = CreatedBooking;

function newKey(): string {
  return typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

const gcalStamp = (ms: number) =>
  new Date(ms)
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');

export function calendarLinks(b: PublicBusiness, c: Created['booking'], manageUrl: string | null) {
  const title = `${c.serviceName} · ${b.name}`;
  const location = [b.address, b.city].filter(Boolean).join(', ');
  const details = `${tb.confirmationNumber}: ${c.code}${manageUrl ? `\n${tb.manageLink}: ${manageUrl}` : ''}`;
  const google = `https://calendar.google.com/calendar/render?${new URLSearchParams({ action: 'TEMPLATE', text: title, dates: `${gcalStamp(c.startsAt)}/${gcalStamp(c.endsAt)}`, details, location, ctz: b.timezone })}`;
  const outlook = `https://outlook.live.com/calendar/0/deeplink/compose?${new URLSearchParams({ path: '/calendar/action/compose', rru: 'addevent', subject: title, startdt: new Date(c.startsAt).toISOString(), enddt: new Date(c.endsAt).toISOString(), body: details, location })}`;
  return { google, outlook };
}

/** Booking wizard: service → staff (if more than one) → date & time → details → confirm → success. */
export function BookingFlow({
  business: b,
  initialServiceId,
  initialAddOnIds = [],
  initialStaffId = null,
  initialStartsAt = null,
  onStepChange,
}: {
  business: PublicBusiness;
  initialServiceId?: string | null;
  /** Services added to the main one on the page (a combined visit). */
  initialAddOnIds?: readonly string[];
  /** Set together with initialStartsAt when the time was already chosen on the page. */
  initialStaffId?: string | null;
  initialStartsAt?: number | null;
  onStepChange?: (s: Step) => void;
}) {
  const multiStaff = b.staff.length > 1;
  const [step, setStepState] = useState<Step>(
    initialServiceId && initialStartsAt
      ? 'details'
      : initialServiceId
        ? multiStaff
          ? 'staff'
          : 'time'
        : 'service',
  );
  const [serviceId, setServiceId] = useState<string | null>(initialServiceId ?? null);
  const [addOnIds, setAddOnIds] = useState<string[]>(() => [...initialAddOnIds]);
  const [staffId, setStaffId] = useState<string | null>(initialStaffId);
  const [startsAt, setStartsAt] = useState<number | null>(initialStartsAt);
  const [details, setDetails] = useState({ name: '', phone: '', email: '', note: '', consent: false });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<Created | null>(null);
  const idem = useRef(newKey());
  const headingRef = useRef<HTMLHeadingElement>(null);
  const serviceIds = serviceId ? [serviceId, ...addOnIds] : [];
  // The visit as one service: the main one plus any add-ons (names joined, time and price added).
  const service = pickServices(b, serviceIds);
  const candidates = addOnCandidates(b.services, serviceId);
  const staffName = staffId ? b.staff.find((s) => s.id === staffId)?.name : null;

  const forwardRef = useRef(true);
  const setStep = (s: Step) => {
    const all: Step[] = ['service', 'staff', 'time', 'details', 'confirm', 'success'];
    forwardRef.current = all.indexOf(s) >= all.indexOf(step);
    setStepState(s);
    onStepChange?.(s);
  };
  // Move focus to the step heading so screen-reader and keyboard users land on the new content.
  // biome-ignore lint/correctness/useExhaustiveDependencies: run on step change only
  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
  }, [step]);

  const order: Step[] = multiStaff
    ? ['service', 'staff', 'time', 'details', 'confirm']
    : ['service', 'time', 'details', 'confirm'];
  const index = order.indexOf(step);
  const back = () => {
    setFormError(null);
    const prev = order[index - 1];
    if (prev) setStep(prev);
  };

  async function submit() {
    if (!service || !startsAt) return;
    setBusy(true);
    setFormError(null);
    try {
      const r = await bookingBackend(b).create(b, {
        serviceId: service.id,
        addOnIds,
        staffId,
        startsAt,
        name: details.name,
        phone: details.phone,
        email: details.email || null,
        note: details.note || null,
        idempotencyKey: idem.current,
      });
      setCreated(r);
      setStep('success');
    } catch (err) {
      if (err instanceof ApiFailure && err.code === 'SLOT_TAKEN') {
        // Keep everything the customer typed; only the time must be chosen again.
        idem.current = newKey();
        setStartsAt(null);
        setStep('time');
        setFormError(tb.slotTaken);
      } else if (err instanceof ApiFailure && err.code === 'OFFLINE') setFormError(tb.offline);
      else if (err instanceof ApiFailure && err.code === 'VALIDATION_FAILED') {
        setStep('details');
        setFormError(err.message);
      } else setFormError(err instanceof ApiFailure ? err.message : tb.genericError);
    } finally {
      setBusy(false);
    }
  }

  function validateDetails(e: FormEvent) {
    e.preventDefault();
    const parsed = CustomerContactInput.safeParse({
      name: details.name,
      phone: details.phone,
      email: details.email || null,
      note: details.note || null,
    });
    const next: Record<string, string> = {};
    if (!parsed.success) {
      const f = fieldErrors(parsed.error);
      if (f.name) next.name = tb.errors.name;
      if (f.phone) next.phone = tb.errors.phone;
      if (f.email) next.email = tb.errors.email;
    }
    if (!details.consent) next.consent = tb.errors.consent;
    setErrors(next);
    if (Object.keys(next).length === 0) {
      setFormError(null);
      setStep('confirm');
    }
  }

  const heading =
    step === 'service'
      ? tb.chooseService
      : step === 'staff'
        ? tb.chooseStaff
        : step === 'time'
          ? tb.chooseDate
          : step === 'details'
            ? tb.details
            : step === 'confirm'
              ? tb.summary
              : tb.successTitle;

  return (
    <div className="flex flex-col gap-4">
      {step !== 'success' && (
        <div className="flex items-center gap-2">
          {index > 0 && (
            <button
              type="button"
              onClick={back}
              className="press -ms-2 flex size-10 items-center justify-center rounded-full hover:bg-ink/5"
              aria-label={tb.back}
            >
              <ChevronBack className="size-5" aria-hidden />
            </button>
          )}
          <div className="flex flex-1 gap-1" aria-hidden>
            {order.map((s, i) => (
              <span
                key={s}
                className={`h-1 flex-1 rounded-full transition-colors duration-[var(--duration-normal)] ${i <= index ? 'bg-accent' : 'bg-line'}`}
              />
            ))}
          </div>
          <span className="text-[13px] font-bold text-muted">{tb.stepOf(index + 1, order.length)}</span>
        </div>
      )}
      {/* Each step slides in from the side it comes from: forward moves leftward in RTL. */}
      <div
        key={step}
        className="step-in flex flex-col gap-4"
        style={{ '--step-from': forwardRef.current ? '-14px' : '14px' } as CSSProperties}
      >
        <Heading
          level={2}
          ref={headingRef}
          tabIndex={-1}
          className="text-[1.25rem] font-extrabold shadow-none outline-none"
        >
          {heading}
        </Heading>
        {formError && step !== 'details' && <FormError message={formError} />}

        {step === 'service' && (
          <div className="flex flex-col gap-4">
            <fieldset className="flex flex-col gap-2">
              <legend className="sr-only">{tb.chooseService}</legend>
              {b.services.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  aria-pressed={s.id === serviceId}
                  onClick={() => {
                    setServiceId(s.id);
                    setAddOnIds([]);
                    setStartsAt(null);
                    // A combinable service stays on this step so others can be added to the visit.
                    if (addOnCandidates(b.services, s.id).length === 0)
                      setStep(multiStaff ? 'staff' : 'time');
                  }}
                  className={`press flex items-start justify-between gap-3 rounded-xl border p-3.5 text-start transition-colors duration-[var(--duration-fast)] hover:border-ink/40 ${s.id === serviceId ? 'border-ink bg-paper' : 'border-line bg-white'}`}
                >
                  <span className="min-w-0">
                    <span className="block font-bold">{s.name}</span>
                    <span className="block text-[14px] text-muted">{fmtMinutes(s.durationMinutes)}</span>
                  </span>
                  <span className="shrink-0 font-bold">
                    {s.priceIsFrom && (
                      <span className="text-[13px] font-medium text-muted">{he.business.priceFrom}</span>
                    )}
                    {formatPrice(s.priceAgorot)}
                  </span>
                </button>
              ))}
            </fieldset>
            {service && candidates.length > 0 && (
              <>
                <AddOnPicker
                  main={b.services.find((s) => s.id === serviceId)?.name ?? ''}
                  candidates={candidates}
                  value={addOnIds}
                  onChange={(ids) => {
                    setAddOnIds(ids);
                    setStartsAt(null);
                  }}
                  total={service}
                />
                <Button size="lg" className="w-full" onClick={() => setStep(multiStaff ? 'staff' : 'time')}>
                  {tb.next}
                </Button>
              </>
            )}
          </div>
        )}

        {step === 'staff' && (
          <fieldset className="flex flex-col gap-2">
            <legend className="sr-only">{tb.chooseStaff}</legend>
            {[{ id: null as string | null, name: tb.anyStaff }, ...b.staff].map((s) => (
              <button
                key={s.id ?? 'any'}
                type="button"
                aria-pressed={s.id === staffId}
                onClick={() => {
                  setStaffId(s.id);
                  setStartsAt(null);
                  setStep('time');
                }}
                className={`press flex min-h-14 items-center gap-3 rounded-xl border p-3 text-start hover:border-ink/40 ${s.id === staffId ? 'border-ink bg-paper' : 'border-line bg-white'}`}
              >
                <span
                  aria-hidden
                  className="flex size-9 items-center justify-center rounded-full bg-paper font-extrabold"
                >
                  {s.id ? s.name.slice(0, 1) : '★'}
                </span>
                <span>
                  <span className="block font-bold">{s.name}</span>
                  {!s.id && <span className="block text-[13px] text-muted">{tb.anyStaffHint}</span>}
                </span>
              </button>
            ))}
          </fieldset>
        )}

        {step === 'time' && service && (
          <TimeStep
            business={b}
            serviceIds={serviceIds}
            staffId={staffId}
            value={startsAt}
            onChange={(ms) => {
              setStartsAt(ms);
              setFormError(null);
              idem.current = newKey();
            }}
            onNext={() => setStep('details')}
          />
        )}

        {step === 'details' && (
          <form onSubmit={validateDetails} noValidate className="flex flex-col gap-4">
            <FormError message={formError} />
            <Field label={tb.name} error={errors.name}>
              {({ id, describedBy, invalid }) => (
                <Input
                  id={id}
                  aria-describedby={describedBy}
                  aria-invalid={invalid}
                  autoComplete="name"
                  maxLength={80}
                  value={details.name}
                  onChange={(e) => setDetails({ ...details, name: e.target.value })}
                />
              )}
            </Field>
            <Field label={tb.phone} hint={tb.phoneHint} error={errors.phone}>
              {({ id, describedBy, invalid }) => (
                <Input
                  id={id}
                  aria-describedby={describedBy}
                  aria-invalid={invalid}
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  dir="ltr"
                  maxLength={20}
                  value={details.phone}
                  onChange={(e) => setDetails({ ...details, phone: e.target.value })}
                />
              )}
            </Field>
            <Field label={tb.email} optional hint={tb.emailHint} error={errors.email}>
              {({ id, describedBy, invalid }) => (
                <Input
                  id={id}
                  aria-describedby={describedBy}
                  aria-invalid={invalid}
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  dir="ltr"
                  value={details.email}
                  onChange={(e) => setDetails({ ...details, email: e.target.value })}
                />
              )}
            </Field>
            <Field label={tb.note} optional>
              {({ id }) => (
                <Textarea
                  id={id}
                  rows={2}
                  maxLength={300}
                  value={details.note}
                  onChange={(e) => setDetails({ ...details, note: e.target.value })}
                />
              )}
            </Field>
            <div className="flex flex-col gap-1">
              <label className="flex cursor-pointer items-start gap-3 text-[14px]">
                <input
                  type="checkbox"
                  className="mt-1 size-5 shrink-0 accent-ink"
                  checked={details.consent}
                  aria-invalid={!!errors.consent}
                  aria-describedby={errors.consent ? 'consent-err' : undefined}
                  onChange={(e) => setDetails({ ...details, consent: e.target.checked })}
                />
                <span>
                  {tb.consent(fmtWindow(b.cancelWindowMinutes))}{' '}
                  <Link to="/privacy" target="_blank" className="font-bold underline underline-offset-2">
                    {tb.privacyLink}
                  </Link>
                  {' · '}
                  <Link to="/terms" target="_blank" className="font-bold underline underline-offset-2">
                    {he.legal.termsTitle}
                  </Link>
                </span>
              </label>
              <p className="text-[13px] leading-relaxed text-muted">
                פרטי החובה נדרשים לקביעת התור ויועברו לעסק לצורך ניהולו. על מחיר, איחור או החזר פונים ישירות
                לעסק.
              </p>
              {errors.consent && (
                <p id="consent-err" className="text-[13px] font-medium text-danger">
                  {errors.consent}
                </p>
              )}
            </div>
            <Button type="submit" size="lg" className="w-full" data-demo="details-next">
              {tb.next}
            </Button>
          </form>
        )}

        {step === 'confirm' && service && startsAt && (
          <div className="flex flex-col gap-4">
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 rounded-xl bg-paper p-4 text-[15px]">
              <dt className="text-muted">{tb.summaryService}</dt>
              <dd className="font-bold">{service.name}</dd>
              {staffName && (
                <>
                  <dt className="text-muted">{tb.summaryStaff}</dt>
                  <dd className="font-bold">{staffName}</dd>
                </>
              )}
              <dt className="text-muted">{tb.summaryWhen}</dt>
              <dd className="font-bold">
                {fmtLongDate(startsAt, b.timezone)} · <Ltr>{fmtTime(startsAt, b.timezone)}</Ltr>
              </dd>
              <dt className="text-muted">{tb.summaryPrice}</dt>
              <dd className="font-bold">
                {service.priceIsFrom && he.business.priceFrom}
                {formatPrice(service.priceAgorot)}
              </dd>
              {(b.address || b.city) && (
                <>
                  <dt className="text-muted">{tb.summaryWhere}</dt>
                  <dd>{[b.address, b.city].filter(Boolean).join(', ')}</dd>
                </>
              )}
              <dt className="text-muted">{tb.name}</dt>
              <dd>
                {details.name} · <Ltr>{details.phone}</Ltr>
              </dd>
            </dl>
            <p className="text-[13px] text-muted">{tb.payAtBusiness}</p>
            <Button
              size="xl"
              className="w-full"
              loading={busy}
              onClick={() => void submit()}
              data-demo="confirm"
            >
              {busy ? tb.confirming : tb.confirm}
            </Button>
          </div>
        )}

        {step === 'success' && created && <Success business={b} created={created} />}
      </div>
    </div>
  );
}

/** One week of availability at a time, with the selected day kept across pages and refreshes. */
export function useWeekSlots(
  b: PublicBusiness,
  serviceIds: readonly string[],
  staffId: string | null,
  refreshKey = 0,
) {
  const today = getZonedParts(Date.now(), b.timezone);
  const todayIso = toIsoDate(today);
  const [page, setPage] = useState(0);
  const [days, setDays] = useState<DaySlots[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const autoAdvanced = useRef(false);
  const [attempt, setAttempt] = useState(0);
  const start = addDays(today, page * 7);

  // One key for the whole visit, so a new add-on refetches like a new service does.
  const serviceKey = serviceIds.join(',');
  // biome-ignore lint/correctness/useExhaustiveDependencies: refetch per page / service / staff / refresh
  useEffect(() => {
    if (!serviceKey) return;
    const ctrl = new AbortController();
    setDays(null);
    setError(null);
    bookingBackend(b)
      .weekSlots(b, { serviceIds: serviceKey.split(','), staffId, from: start, days: 7 }, ctrl.signal)
      .then(
        (rd) => {
          setDays(rd);
          const first = rd.find((d) => d.slots.length > 0);
          setSelectedDay((cur) =>
            cur && rd.some((d) => d.date === cur && d.slots.length) ? cur : (first?.date ?? null),
          );
          // Nothing this week on first load: jump ahead once.
          if (!first && page === 0 && !autoAdvanced.current) {
            autoAdvanced.current = true;
            setPage(1);
          }
        },
        (err) => {
          if ((err as Error).name === 'AbortError') return;
          setError(err instanceof ApiFailure && err.code === 'OFFLINE' ? tb.slotsOffline : tb.slotsError);
        },
      );
    return () => ctrl.abort();
  }, [page, serviceKey, staffId, b.slug, refreshKey, attempt]);

  const dayOptions = Array.from({ length: 7 }, (_, i) => {
    const d: LocalDate = addDays(start, i);
    const iso = toIsoDate(d);
    const ds = days?.find((x) => x.date === iso);
    const available = !!ds && ds.slots.length > 0;
    const wd = he.weekdaysShort[weekdayOf(d)] ?? '';
    return {
      key: iso,
      weekday: iso === todayIso ? tb.today : wd,
      date: `${d.day}.${d.month}`,
      day: d.day,
      available,
      isToday: iso === todayIso,
      ariaLabel: `${he.weekdays[weekdayOf(d)]} ${d.day}.${d.month}${available ? '' : ` — ${tb.dayUnavailable}`}`,
    };
  });
  return {
    page,
    setPage,
    start,
    days,
    error,
    selectedDay,
    setSelectedDay,
    dayOptions,
    slots: days?.find((d) => d.date === selectedDay)?.slots ?? [],
    anyThisWeek: !!days?.some((d) => d.slots.length > 0),
    retry: () => setAttempt((n) => n + 1),
  };
}

const MAX_WEEK_PAGE = 26;

/** Loading failed (with a retry), or nothing free this week (with a way to the next one). */
export function SlotsNotice({ w }: { w: ReturnType<typeof useWeekSlots> }) {
  if (w.error)
    return (
      <div
        role="alert"
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger/30 bg-white p-3 text-[15px]"
      >
        <span className="font-medium">{w.error}</span>
        <Button variant="secondary" size="sm" onClick={w.retry}>
          {tb.retry}
        </Button>
      </div>
    );
  if (w.days && !w.anyThisWeek)
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-paper p-4 text-[15px] text-muted">
        <span>{w.page < MAX_WEEK_PAGE ? tb.noSlotsWeek : tb.noSlotsRange}</span>
        {w.page < MAX_WEEK_PAGE && (
          <Button variant="secondary" size="sm" onClick={() => w.setPage((p) => p + 1)}>
            {tb.nextWeek}
          </Button>
        )}
      </div>
    );
  return null;
}

function TimeStep({
  business: b,
  serviceIds,
  staffId,
  value,
  onChange,
  onNext,
}: {
  business: PublicBusiness;
  serviceIds: readonly string[];
  staffId: string | null;
  value: number | null;
  onChange: (ms: number) => void;
  onNext: () => void;
}) {
  const w = useWeekSlots(b, serviceIds, staffId);
  const { page, setPage, days, error, selectedDay, setSelectedDay, dayOptions, slots, anyThisWeek } = w;
  const sel = selectedDay ? parseIsoDate(selectedDay) : null;

  return (
    <div className="flex flex-col gap-4">
      <DayStrip
        days={dayOptions}
        selected={selectedDay}
        onSelect={setSelectedDay}
        onPrev={() => setPage((p) => Math.max(0, p - 1))}
        onNext={() => setPage((p) => p + 1)}
        canPrev={page > 0}
        canNext={page < MAX_WEEK_PAGE}
        label={tb.chooseDate}
      />
      <SlotsNotice w={w} />
      {!days && !error && (
        <div className="grid grid-cols-3 gap-2" role="status" aria-label={tb.loadingSlots}>
          {Array.from({ length: 9 }, (_, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: placeholders
            <Skeleton key={i} className="h-11 rounded-[var(--radius-control)]" />
          ))}
        </div>
      )}
      {days && anyThisWeek && slots.length > 0 && (
        <>
          <Heading level={3} className="text-[15px] font-bold">
            {tb.chooseTime}
            {sel && (
              <span className="font-normal text-muted">
                {' '}
                · {he.weekdays[weekdayOf(sel)]} {sel.day}.{sel.month}
              </span>
            )}
          </Heading>
          <TimeSlots
            label={tb.chooseTime}
            columns={4}
            slots={slots.map((s) => ({ key: String(s.startsAt), label: fmtTime(s.startsAt, b.timezone) }))}
            selected={value ? String(value) : null}
            onSelect={(k) => onChange(Number(k))}
          />
        </>
      )}
      <div className="pb-safe sticky bottom-0 -mx-5 border-t border-line bg-white px-5 pt-3">
        <Button size="lg" className="w-full" disabled={!value} onClick={onNext} data-demo="time-next">
          {value ? `${tb.next} · ${fmtTime(value, b.timezone)}` : tb.chooseTime}
        </Button>
      </div>
    </div>
  );
}

function Success({ business: b, created }: { business: PublicBusiness; created: Created }) {
  const c = created.booking;
  const manageUrl = created.manageToken ? `${siteOrigin()}/m/${created.manageToken}` : null;
  const links = calendarLinks(b, c, manageUrl);
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-col gap-5" role="status">
      <div className="flex items-center gap-3">
        <span className="flex size-12 items-center justify-center rounded-full bg-accent" aria-hidden>
          <Check className="size-6 text-on-accent" strokeWidth={3} />
        </span>
        <div>
          <p className="font-bold">
            {created.sandbox
              ? 'כך ייראה אישור התור אצל הלקוחות שלכם.'
              : created.confirmationEmail
                ? tb.successBody
                : 'התור נשמר. שמרו את הקישור לשינוי או ביטול.'}
          </p>
          <p className="text-[14px] text-muted">
            {tb.confirmationNumber}: <Ltr className="font-extrabold text-ink">{c.code}</Ltr>
          </p>
        </div>
      </div>
      <div className="rounded-xl bg-paper p-4">
        <p className="font-extrabold">{c.serviceName}</p>
        <p>
          {fmtLongDate(c.startsAt, b.timezone)} ·{' '}
          <Ltr>{`${fmtTime(c.startsAt, b.timezone)}–${fmtTime(c.endsAt, b.timezone)}`}</Ltr>
        </p>
        <p className="text-[14px] text-muted">
          {b.name}
          {b.address && ` · ${b.address}`}
        </p>
      </div>
      {created.sandbox && (
        <p className="flex items-start gap-2 rounded-xl border border-dashed border-ink/25 p-3 text-[14px]">
          <Info className="mt-0.5 size-4 shrink-0 text-accent-ink" aria-hidden />
          זו הדגמה: לא נקבע תור, לא נשמרו פרטים ולא נשלחה הודעה.
        </p>
      )}
      {!created.sandbox && (
        <div>
          <Heading level={3} className="mb-2 flex items-center gap-2 text-[15px] font-bold">
            <CalendarPlus className="size-5" aria-hidden />
            {tb.addToCalendar}
          </Heading>
          <div className="grid gap-2 @min-[40rem]:grid-cols-3">
            <a
              className={buttonClass('secondary', 'md')}
              href={links.google}
              target="_blank"
              rel="noopener noreferrer"
            >
              Google
            </a>
            {created.manageToken && (
              <a
                className={buttonClass('secondary', 'md')}
                href={`/api/v1/public/manage/${encodeURIComponent(created.manageToken)}/ics`}
                download
              >
                <Download className="size-4" aria-hidden />
                Apple / ICS
              </a>
            )}
            <a
              className={buttonClass('secondary', 'md')}
              href={links.outlook}
              target="_blank"
              rel="noopener noreferrer"
            >
              Outlook
            </a>
          </div>
        </div>
      )}
      {manageUrl && (
        <div className="flex flex-col gap-2 rounded-xl border border-line p-3">
          <p className="flex items-center gap-2 text-[15px] font-bold">
            <Link2 className="size-5" aria-hidden />
            {tb.manageLink}
          </p>
          <p className="text-[13px] text-muted">הקישור אישי. מי שמחזיק בו יכול לשנות או לבטל את התור.</p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="dark"
              size="sm"
              onClick={() => {
                void navigator.clipboard.writeText(manageUrl).then(
                  () => setCopied(true),
                  () => {},
                );
              }}
            >
              <Copy className="size-4" aria-hidden />
              {copied ? tb.copied : tb.copyLink}
            </Button>
            <a href={manageUrl} className={buttonClass('ghost', 'sm')}>
              {he.manage.title}
            </a>
          </div>
        </div>
      )}
      {!created.sandbox && <AdSlot placement="booking_confirmation" category={b.category} />}
    </div>
  );
}
