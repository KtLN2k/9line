import { addDays, formatPrice, type PublicBusiness, type PublicService } from '@9line/shared';
import { he } from '@9line/shared/i18n';
import { CalendarDays, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { fmtTime } from '../../lib/format';
import { SlotsNotice, useWeekSlots } from '../booking/BookingFlow';
import { staffForVisit } from '../booking/backend';
import { DayStrip, TimeSlots } from '../calendar/SlotPicker';
import { Button, Skeleton } from '../ui';
import { ArrowForward } from '../ui/DirIcons';
import { Heading } from './heading';

const tb = he.booking;

function monthCaption(start: { year: number; month: number; day: number }) {
  const end = addDays(start, 6);
  const fmt = (d: { year: number; month: number }, withYear: boolean) =>
    new Intl.DateTimeFormat('he-IL', {
      month: 'long',
      ...(withYear ? { year: 'numeric' } : {}),
      timeZone: 'UTC',
    }).format(Date.UTC(d.year, d.month - 1, 1));
  if (end.month === start.month) return fmt(start, true);
  return start.year === end.year
    ? `${fmt(start, false)}–${fmt(end, true)}`
    : `${fmt(start, true)} – ${fmt(end, true)}`;
}

/**
 * Desktop booking card next to the services: date and time are chosen right on the page;
 * the details and confirmation steps then open in the booking dialog.
 */
export function InlineSchedule({
  business: b,
  service,
  serviceIds,
  refreshKey,
  ids = { section: 'booking', title: 'schedule-title' },
  onContinue,
}: {
  business: PublicBusiness;
  /** The visit as one service (main + add-ons combined), for the summary. */
  service: PublicService;
  /** The main service first, then any add-ons. */
  serviceIds: readonly string[];
  refreshKey: number;
  ids?: { section: string; title: string };
  onContinue: (pick: { startsAt: number; staffId: string | null }) => void;
}) {
  const multiStaff = b.staff.length > 1;
  const staff = staffForVisit(b, serviceIds);
  const [staffId, setStaffId] = useState<string | null>(null);
  if (staffId && !staff.some((s) => s.id === staffId)) setStaffId(null);
  const [value, setValue] = useState<number | null>(null);
  const w = useWeekSlots(b, serviceIds, staffId, refreshKey);
  // A new service, add-on or staff choice invalidates the chosen time.
  const key = `${serviceIds.join(',')}:${staffId}:${refreshKey}`;
  const [forKey, setForKey] = useState(key);
  if (key !== forKey) {
    setForKey(key);
    setValue(null);
  }

  if (!staff.length)
    return (
      <p id={ids.section} className="rounded-2xl bg-paper p-5">
        אין איש צוות שמציע את כל השירותים שבחרת. אפשר לשנות את הבחירה או לקבוע תורים נפרדים.
      </p>
    );
  return (
    <section
      id={ids.section}
      aria-labelledby={ids.title}
      className="flex flex-col gap-4 rounded-[20px] bg-paper p-6"
    >
      <Heading level={2} id={ids.title} className="flex items-center gap-2.5 text-[1.375rem] font-extrabold">
        <CalendarDays className="size-6 text-accent-ink" aria-hidden />
        בחירת מועד
      </Heading>

      {multiStaff && (
        <fieldset className="flex flex-wrap gap-2">
          <legend className="mb-2 text-[15px] font-bold">{tb.chooseStaff}</legend>
          {[
            { id: null as string | null, name: tb.anyStaff, photo: null as string | null | undefined },
            ...staff,
          ].map((s) => (
            <button
              key={s.id ?? 'any'}
              type="button"
              aria-pressed={s.id === staffId}
              onClick={() => setStaffId(s.id)}
              className={`press min-h-10 max-w-full wrap-anywhere rounded-full border px-4 text-[14px] font-bold transition-colors duration-[var(--duration-fast)] ${
                s.id === staffId ? 'border-ink bg-ink text-white' : 'border-line bg-white hover:border-ink/40'
              }`}
            >
              {s.photo && (
                <img
                  src={s.photo}
                  alt=""
                  width={24}
                  height={24}
                  loading="lazy"
                  className="-ms-2 me-2 inline-block size-6 rounded-full object-cover align-middle"
                />
              )}
              {s.name}
            </button>
          ))}
        </fieldset>
      )}

      <DayStrip
        caption={monthCaption(w.start)}
        days={w.dayOptions}
        selected={w.selectedDay}
        onSelect={w.setSelectedDay}
        onPrev={() => w.setPage((p) => Math.max(0, p - 1))}
        onNext={() => w.setPage((p) => p + 1)}
        canPrev={w.page > 0}
        canNext={w.page < 26}
        label={tb.chooseDate}
      />

      <div className="border-t border-line pt-4">
        <Heading level={3} className="mb-3 text-[15px] font-bold">
          {tb.chooseTime}
        </Heading>
        <SlotsNotice w={w} />
        {!w.days && !w.error && (
          <div className="grid grid-cols-3 gap-2" role="status" aria-label={tb.loadingSlots}>
            {Array.from({ length: 6 }, (_, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: placeholders
              <Skeleton key={i} className="h-11 rounded-[var(--radius-control)]" />
            ))}
          </div>
        )}
        {w.days && w.slots.length > 0 && (
          <div className="-m-1 max-h-[15.5rem] overflow-y-auto p-1">
            <TimeSlots
              label={tb.chooseTime}
              slots={w.slots.map((s) => ({
                key: String(s.startsAt),
                label: fmtTime(s.startsAt, b.timezone),
              }))}
              selected={value ? String(value) : null}
              onSelect={(k) => setValue(Number(k))}
            />
          </div>
        )}
      </div>

      <div className="flex flex-col gap-3 border-t border-line pt-4">
        <p className="flex items-baseline justify-between gap-3 text-[16px] font-extrabold">
          <span className="min-w-0 truncate">
            {service.name}
            {value && (
              <span className="font-medium text-muted">
                {' · '}
                <bdi dir="ltr">{fmtTime(value, b.timezone)}</bdi>
              </span>
            )}
          </span>
          <span className="shrink-0">
            {service.priceIsFrom && (
              <span className="text-[13px] font-medium text-muted">{he.business.priceFrom}</span>
            )}
            {formatPrice(service.priceAgorot)}
          </span>
        </p>
        <Button
          variant="dark"
          size="lg"
          className="w-full"
          disabled={!value}
          data-demo="inline-next"
          onClick={() => {
            if (!value) return;
            // With "any staff", the server assigns whoever is free at that time.
            onContinue({ startsAt: value, staffId });
          }}
        >
          {value ? 'המשך לפרטים' : tb.chooseTime}
          <ArrowForward className="size-5 text-accent" aria-hidden />
        </Button>
        <p className="flex items-center justify-center gap-1.5 text-[13px] font-semibold text-muted">
          <ShieldCheck className="size-4 text-accent-ink" aria-hidden />
          {tb.noPrepay}
        </p>
      </div>
    </section>
  );
}
