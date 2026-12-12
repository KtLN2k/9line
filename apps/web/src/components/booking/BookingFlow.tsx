import {
  addDays,
  addOnCandidates,
  type CalendarEventInput,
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
import { Check, Clock, Copy, Hourglass, Info, Link2, User } from 'lucide-react';
import { type CSSProperties, type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ApiFailure } from '../../lib/api';
import { fmtLongDate, fmtMinutes, fmtTime, fmtWindow } from '../../lib/format';
import { saveBooking } from '../../lib/myBookings';
import { siteOrigin } from '../../lib/native';
import { AdSlot } from '../AdSlot';
import { Heading } from '../business/heading';
import { DayStrip, TimeSlots } from '../calendar/SlotPicker';
import { Button, buttonClass, Field, FormError, Input, Ltr, Skeleton, Textarea } from '../ui';
import { ChevronBack } from '../ui/DirIcons';
import { AddOnPicker } from './AddOnPicker';
import { AddToCalendar } from './AddToCalendar';
import { bookingBackend, type CreatedBooking, type DaySlots, pickServices } from './backend';
import {
  BookingSummary,
  BookingTrail,
  dayLabel,
  groupByDayPart,
  NearestButton,
  NearestSlot,
  StaffAvatar,
  type TrailItem,
} from './parts';
import { ReminderButton } from './ReminderButton';

const tb = he.booking;
type Step = 'service' | 'staff' | 'time' | 'details' | 'confirm' | 'success';

type Created = CreatedBooking;

function newKey(): string {
  return typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

/** The event details sent to an external calendar must omit the private booking-management link. */
function bookingCalendarEvent(b: PublicBusiness, c: Created['booking']): CalendarEventInput {
  return {
    title: `${c.serviceName} · ${b.name}`,
    startsAt: c.startsAt,
    endsAt: c.endsAt,
    details: `${tb.confirmationNumber}: ${c.code}`,
    location: [b.address, b.city].filter(Boolean).join(', ') || null,
    timeZone: b.timezone,
  };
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
        ? multiStaff && !initialStaffId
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

  const summaryStaff = multiStaff ? (staffName ?? tb.nearestAnyStaff) : (b.staff[0]?.name ?? null);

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

  const past = (s: Step) => order.indexOf(s) < index || step === 'success';
  const trail: TrailItem[] = [
    {
      key: 'service',
      label: tb.trailService,
      value: service?.name ?? null,
      current: step === 'service',
      onEdit: () => setStep('service'),
    },
    ...(multiStaff
      ? [
          {
            key: 'staff',
            label: tb.trailStaff,
            value: past('staff') ? (staffName ?? tb.nearestAnyStaff) : null,
            current: step === 'staff',
            onEdit: () => setStep('staff'),
          },
        ]
      : []),
    {
      key: 'time',
      label: tb.trailTime,
      value: startsAt ? `${dayLabel(startsAt, b.timezone)} · ${fmtTime(startsAt, b.timezone)}` : null,
      current: step === 'time',
      onEdit: () => setStep('time'),
    },
  ];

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
              : created?.pending
                ? he.requests.successTitle
                : tb.successTitle;

  return (
    <div className="flex flex-col gap-4">
      {step !== 'success' && (
        <div className="flex items-center gap-1.5">
          {index > 0 && (
            <button
              type="button"
              onClick={back}
              className="press -ms-2 flex size-10 shrink-0 items-center justify-center rounded-full hover:bg-ink/5"
              aria-label={tb.back}
            >
              <ChevronBack className="size-5" aria-hidden />
            </button>
          )}
          <div className="min-w-0 flex-1">
            <BookingTrail items={trail} progress={tb.stepOf(index + 1, order.length)} />
          </div>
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
                  data-selected={s.id === serviceId ? '' : undefined}
                  className="bk-option press flex items-center justify-between gap-3 p-4 text-start"
                >
                  <span className="min-w-0">
                    <span className="block text-[16px] font-bold">{s.name}</span>
                    <span className="mt-0.5 flex items-center gap-1 text-[13px] text-muted">
                      <Clock className="size-3.5" aria-hidden />
                      {fmtMinutes(s.durationMinutes)}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    <span className="bk-price">
                      {s.priceIsFrom && (
                        <span className="text-[12px] font-medium opacity-80">{he.business.priceFrom}</span>
                      )}
                      {formatPrice(s.priceAgorot)}
                    </span>
                    <span className="bk-tick" aria-hidden>
                      <Check className="size-3.5" strokeWidth={3} />
                    </span>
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
          <div className="flex flex-col gap-4">
            <NearestSlot
              business={b}
              serviceIds={serviceIds}
              hint={tb.nearestAnyStaff}
              onPick={(ms) => {
                setStaffId(null);
                setStartsAt(ms);
                setFormError(null);
                idem.current = newKey();
                setStep('details');
              }}
            />
            <fieldset className="grid grid-cols-2 gap-2.5">
              <legend className="sr-only">{tb.chooseStaff}</legend>
              {[
                {
                  id: null as string | null,
                  name: tb.anyStaff,
                  photo: null as string | null | undefined,
                  title: null as string | null | undefined,
                },
                ...b.staff,
              ].map((s) => (
                <button
                  key={s.id ?? 'any'}
                  type="button"
                  aria-pressed={s.id === staffId}
                  data-selected={s.id === staffId ? '' : undefined}
                  onClick={() => {
                    setStaffId(s.id);
                    setStartsAt(null);
                    setStep('time');
                  }}
                  className="bk-option press flex min-h-32 flex-col items-center justify-center gap-2 p-3 text-center"
                >
                  <StaffAvatar name={s.name} photo={s.photo} any={!s.id} size="lg" />
                  <span className="block text-[15px] font-bold leading-tight">{s.name}</span>
                  {s.title && <span className="block text-[12px] leading-snug text-muted">{s.title}</span>}
                  {!s.id && (
                    <span className="block text-[12px] leading-snug text-muted">{tb.anyStaffHint}</span>
                  )}
                </button>
              ))}
            </fieldset>
          </div>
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
            {service && startsAt && (
              <BookingSummary
                business={b}
                service={service}
                staffName={summaryStaff}
                startsAt={startsAt}
                compact
              />
            )}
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
            <StickyCta>
              <Button type="submit" size="lg" className="w-full" data-demo="details-next">
                {tb.next}
              </Button>
            </StickyCta>
          </form>
        )}

        {step === 'confirm' && service && startsAt && (
          <div className="flex flex-col gap-4">
            <BookingSummary business={b} service={service} staffName={summaryStaff} startsAt={startsAt} />
            <p className="flex items-center gap-2 text-[14px] text-muted">
              <User className="size-4 shrink-0" aria-hidden />
              <span>
                {details.name} · <Ltr>{details.phone}</Ltr>
              </span>
            </p>
            {b.approvalRequired && (
              <p className="flex items-start gap-2 rounded-xl bg-accent-soft/70 p-3 text-[14px] font-semibold">
                <Hourglass className="mt-0.5 size-4 shrink-0 text-accent-ink" aria-hidden />
                {he.requests.approvalNote}
              </p>
            )}
            <p className="text-[13px] text-muted">{tb.payAtBusiness}</p>
            <StickyCta>
              <Button
                size="xl"
                className="w-full"
                loading={busy}
                onClick={() => void submit()}
                data-demo="confirm"
              >
                {busy ? tb.confirming : b.approvalRequired ? he.requests.ctaSend : tb.confirm}
              </Button>
            </StickyCta>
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

  // The soonest free time this week is already in the loaded week: offer it as one tap.
  const soonest = page === 0 && !value ? days?.flatMap((d) => d.slots)[0] : undefined;

  return (
    <div className="flex flex-col gap-4">
      {soonest && (
        <NearestButton
          business={b}
          startsAt={soonest.startsAt}
          onPick={(ms) => {
            onChange(ms);
            onNext();
          }}
        />
      )}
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
          <Heading level={3} className="flex items-baseline justify-between gap-2 text-[15px] font-bold">
            <span>
              {tb.chooseTime}
              {sel && (
                <span className="font-normal text-muted">
                  {' '}
                  · {he.weekdays[weekdayOf(sel)]} {sel.day}.{sel.month}
                </span>
              )}
            </span>
            <span className="text-[12px] font-medium text-muted">{tb.slotsCount(slots.length)}</span>
          </Heading>
          {groupByDayPart(slots, b.timezone).map((g) => (
            <div key={g.part} className="flex flex-col gap-2">
              <p className="text-[12px] font-bold tracking-wide text-muted">{tb.dayParts[g.part]}</p>
              <TimeSlots
                label={`${tb.chooseTime} · ${tb.dayParts[g.part]}`}
                columns={4}
                slots={g.slots.map((s) => ({
                  key: String(s.startsAt),
                  label: fmtTime(s.startsAt, b.timezone),
                }))}
                selected={value ? String(value) : null}
                onSelect={(k) => onChange(Number(k))}
              />
            </div>
          ))}
        </>
      )}
      <StickyCta>
        <Button size="lg" className="w-full" disabled={!value} onClick={onNext} data-demo="time-next">
          {value
            ? `${tb.next} · ${dayLabel(value, b.timezone)} ${fmtTime(value, b.timezone)}`
            : tb.chooseTime}
        </Button>
      </StickyCta>
    </div>
  );
}

/** Keeps the step's main action in reach at the bottom of the sheet while the content scrolls. */
function StickyCta({ children }: { children: ReactNode }) {
  return <div className="bk-sticky pb-safe sticky bottom-0 -mx-5 px-5 pt-3">{children}</div>;
}

function Success({ business: b, created }: { business: PublicBusiness; created: Created }) {
  const c = created.booking;
  const manageUrl = created.manageToken ? `${siteOrigin()}/m/${created.manageToken}` : null;
  const [copied, setCopied] = useState(false);
  const pending = Boolean(created.pending);
  // Keep the booking on this device, so "My bookings" can list it without an account.
  useEffect(() => {
    if (created.sandbox || !created.manageToken) return;
    saveBooking({
      token: created.manageToken,
      slug: b.slug,
      businessName: b.name,
      serviceName: c.serviceName,
      startsAt: c.startsAt,
    });
  }, [created, b.slug, b.name, c.serviceName, c.startsAt]);
  return (
    <div className="flex flex-col gap-5" role="status">
      <div className="flex flex-col items-center gap-3 pt-2 text-center">
        <span className="bk-done" data-pending={pending || undefined} aria-hidden>
          {pending ? (
            <Hourglass className="size-8" strokeWidth={2.5} />
          ) : (
            <Check className="size-9" strokeWidth={3} />
          )}
        </span>
        <p className="text-[15px] font-bold">
          {created.sandbox
            ? 'כך ייראה אישור התור אצל הלקוחות שלכם.'
            : pending
              ? `${he.requests.successBody(b.name)}${created.confirmationEmail ? ` ${he.requests.successEmailNote}` : ''}`
              : created.confirmationEmail
                ? tb.successBody
                : 'התור נשמר. שמרו את הקישור לשינוי או ביטול.'}
        </p>
      </div>
      <div className="bk-ticket">
        <div className="flex flex-col gap-1 p-5">
          <p className="text-[13px] font-bold text-muted">{b.name}</p>
          <p className="text-[19px] font-extrabold leading-tight">{c.serviceName}</p>
          <p className="text-[16px] font-bold">
            {dayLabel(c.startsAt, b.timezone)} ·{' '}
            <Ltr>{`${fmtTime(c.startsAt, b.timezone)}–${fmtTime(c.endsAt, b.timezone)}`}</Ltr>
          </p>
          <p className="text-[14px] text-muted">
            {fmtLongDate(c.startsAt, b.timezone)}
            {b.address && ` · ${b.address}`}
          </p>
        </div>
        <div className="bk-ticket-tear" aria-hidden />
        {pending ? (
          <div className="flex items-center justify-between gap-3 px-5 py-4">
            <span className="text-[13px] font-bold text-muted">סטטוס</span>
            <span className="bk-pending-badge">{he.requests.statusPending}</span>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-3 px-5 py-4">
            <span className="text-[13px] font-bold text-muted">{tb.confirmationNumber}</span>
            <Ltr className="text-[20px] font-extrabold tracking-[0.12em]">{c.code}</Ltr>
          </div>
        )}
      </div>
      {created.sandbox && (
        <p className="flex items-start gap-2 rounded-xl border border-dashed border-ink/25 p-3 text-[14px]">
          <Info className="mt-0.5 size-4 shrink-0 text-accent-ink" aria-hidden />
          זו הדגמה: לא נקבע תור, לא נשמרו פרטים ולא נשלחה הודעה.
        </p>
      )}
      {!created.sandbox && !pending && created.manageToken && (
        <ReminderButton token={created.manageToken} startsAt={c.startsAt} />
      )}
      {!created.sandbox && !pending && (
        <AddToCalendar event={bookingCalendarEvent(b, c)} manageToken={created.manageToken} />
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
