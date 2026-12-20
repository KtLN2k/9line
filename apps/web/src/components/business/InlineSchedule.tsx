import { formatPrice, type PublicBusiness, type PublicService } from '@9line/shared';
import { he } from '@9line/shared/i18n';
import { CalendarDays, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { fmtTime } from '../../lib/format';
import { SlotsNotice, useWeekSlots } from '../booking/BookingFlow';
import { staffForVisit } from '../booking/backend';
import { StaffPicker } from '../booking/parts';
import { DayStrip, monthCaption, TimeSlots } from '../calendar/SlotPicker';
import { Button, Skeleton } from '../ui';
import { ArrowForward } from '../ui/DirIcons';
import { Heading } from './heading';

const tb = he.booking;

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
      className="booking-schedule flex min-w-0 flex-col gap-3 rounded-[20px] bg-paper p-5"
    >
      <Heading level={2} id={ids.title} className="flex items-center gap-2.5 text-[1.375rem] font-extrabold">
        <CalendarDays className="size-6 text-accent-ink" aria-hidden />
        בחירת מועד
      </Heading>

      {multiStaff && <StaffPicker staff={staff} value={staffId} onChange={setStaffId} />}

      <DayStrip
        caption={monthCaption(w.start)}
        days={w.dayOptions}
        selected={w.selectedDay}
        onSelect={(day) => {
          if (day !== w.selectedDay) setValue(null);
          w.setSelectedDay(day);
        }}
        onPrev={() => {
          setValue(null);
          w.setPage((p) => Math.max(0, p - 1));
        }}
        onNext={() => {
          setValue(null);
          w.setPage((p) => p + 1);
        }}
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
          <div
            key={`${staffId}:${w.selectedDay}`}
            className="booking-times -m-1 max-h-[15.5rem] overflow-y-auto p-1"
          >
            <TimeSlots
              columns={4}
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
