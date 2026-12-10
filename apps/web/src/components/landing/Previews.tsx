import { formatPrice } from '@9line/shared';
import { he } from '@9line/shared/i18n';
import { CalendarDays, ChevronLeft, ChevronRight, Menu, Plus, Scissors, Settings, Users } from 'lucide-react';
import { type GridEvent, WeekGrid } from '../calendar/WeekGrid';
import { Badge, Logo } from '../ui';

const m = he.landing.mock;

/**
 * Product illustrations built from the real calendar/slot components with sample content.
 * They are images of the product: one accessible name for screen readers, "המחשה" tag visually.
 */
export function PhonePreview({ className = '' }: { className?: string }) {
  return (
    <div
      role="img"
      aria-label={`${he.landing.previewCustomerLabel} (${he.landing.mockDemoTag})`}
      className={className}
    >
      <div
        aria-hidden
        className="w-[15.5rem] rounded-[2.4rem] border-[9px] border-ink bg-white text-ink shadow-[0_30px_60px_-30px_rgb(0_0_0/0.6)]"
      >
        <div className="overflow-hidden rounded-[1.75rem]">
          <div className="flex items-center justify-between px-4 pt-3 pb-1 text-[10px] font-bold" dir="ltr">
            <span>10:24</span>
            <span className="h-4 w-16 rounded-full bg-ink" />
            <span>●●●</span>
          </div>
          <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
            <Logo className="h-4 w-auto" />
            <Menu className="size-4" />
          </div>
          <div className="flex flex-col items-center gap-1 border-b border-line py-3">
            <Scissors className="size-5" />
            <p className="text-[15px] font-extrabold">{m.businessName}</p>
            <p className="text-[11px] text-muted">{m.bookTitle}</p>
          </div>
          <div className="space-y-2 p-3">
            <p className="text-[11px] font-bold">{m.chooseDate}</p>
            <div className="grid grid-cols-5 gap-1">
              {m.days.map((d) => (
                <span
                  key={d.date}
                  className={`flex flex-col items-center rounded-md border py-1 text-[10px] leading-tight ${d.date === m.selectedDay ? 'border-accent bg-accent font-bold' : 'border-line'}`}
                >
                  <span>{d.weekday}</span>
                  <span dir="ltr">{d.date}</span>
                </span>
              ))}
            </div>
            <p className="pt-1 text-[11px] font-bold">{m.chooseTime}</p>
            <div className="grid grid-cols-3 gap-1">
              {m.times.map((t) => (
                <span
                  key={t}
                  dir="ltr"
                  className={`rounded-md border py-1.5 text-center text-[11px] font-bold ${t === m.selectedTime ? 'border-accent bg-accent' : 'border-line'}`}
                >
                  {t}
                </span>
              ))}
            </div>
            <span className="mt-1 flex h-9 items-center justify-center rounded-lg bg-accent text-[12px] font-extrabold">
              {m.confirm}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

export function BookingCardPreview({ className = '' }: { className?: string }) {
  return (
    <div
      aria-hidden
      className={`w-[15rem] rounded-2xl bg-white p-4 text-ink shadow-[0_24px_50px_-24px_rgb(0_0_0/0.5)] ${className}`}
    >
      <p className="text-[15px] font-extrabold">{m.bookTitle}</p>
      <div className="mt-3 flex items-center justify-between rounded-lg border border-line px-2 py-2 text-[12px]">
        <ChevronRight className="icon-dir size-4" />
        <span className="font-bold">{m.dateLabel}</span>
        <ChevronLeft className="icon-dir size-4" />
      </div>
      <div className="mt-2 grid grid-cols-3 gap-1.5">
        {m.times.slice(0, 6).map((t) => (
          <span
            key={t}
            dir="ltr"
            className={`rounded-md border py-1.5 text-center text-[12px] font-bold ${t === m.selectedTime ? 'border-accent bg-accent' : 'border-line'}`}
          >
            {t}
          </span>
        ))}
      </div>
    </div>
  );
}

const events: GridEvent[] = m.events.map((e, i) => ({
  id: String(i),
  dayKey: e.day,
  start: e.start,
  end: e.end,
  title: e.customer,
  subtitle: e.service,
  highlight: 'highlight' in e && e.highlight,
}));

export function CalendarPreview({ className = '' }: { className?: string }) {
  const nav = [
    { label: m.calendarTitle, Icon: CalendarDays, active: true },
    { label: he.app.nav.services, Icon: Scissors },
    { label: he.app.nav.customers, Icon: Users },
    { label: he.app.nav.settings, Icon: Settings },
  ];
  return (
    <div
      role="img"
      aria-label={`${he.landing.previewOwnerLabel} (${he.landing.mockDemoTag})`}
      className={className}
    >
      <div
        aria-hidden
        className="overflow-hidden rounded-2xl border border-line bg-white shadow-[0_30px_70px_-40px_rgb(0_0_0/0.35)]"
      >
        <div className="flex">
          <div className="hidden w-44 shrink-0 flex-col gap-1 border-e border-line p-3 sm:flex">
            <Logo className="mb-3 h-5 w-auto self-start" />
            {nav.map(({ label, Icon, active }) => (
              <span
                key={label}
                className={`flex items-center gap-2 rounded-lg px-2.5 py-2 text-[13px] font-medium ${active ? 'bg-accent-soft font-bold' : 'text-ink/75'}`}
              >
                <Icon className={`size-4 ${active ? 'text-accent-hover' : ''}`} />
                {label}
              </span>
            ))}
          </div>
          <div className="min-w-0 flex-1 p-3 sm:p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <p className="text-[16px] font-extrabold">{m.calendarTitle}</p>
              <span className="inline-flex items-center gap-1 rounded-lg bg-ink px-2.5 py-1.5 text-[12px] font-bold text-white">
                <Plus className="size-3.5" />
                {m.newBooking}
              </span>
            </div>
            <div className="mb-3 inline-flex items-center gap-2 rounded-lg border border-line px-2 py-1 text-[12px]">
              <ChevronRight className="icon-dir size-3.5" />
              {m.calendarRange}
              <ChevronLeft className="icon-dir size-3.5" />
            </div>
            <WeekGrid
              label={m.calendarTitle}
              days={m.days.map((d) => ({
                key: d.date,
                weekday: d.weekday,
                date: d.date,
                isToday: d.date === m.selectedDay,
              }))}
              events={events}
              startHour={9}
              endHour={14}
              hourHeight={54}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

export function AgendaPreview({ className = '' }: { className?: string }) {
  return (
    <div
      role="img"
      aria-label={`${he.landing.previewOwnerLabel} (${he.landing.mockDemoTag})`}
      className={className}
    >
      <div aria-hidden className="space-y-2">
        {m.agenda.map((a, i) => (
          <div
            key={a.time}
            className={`flex items-center gap-3 rounded-xl border p-3 ${i === 1 ? 'border-accent bg-accent-soft' : 'border-line bg-white'}`}
          >
            <span dir="ltr" className="w-12 text-[15px] font-extrabold">
              {a.time}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px] font-bold">{a.customer}</span>
              <span className="block text-[12px] text-muted">{a.service}</span>
            </span>
            <span className="text-[13px] font-bold">{formatPrice(i === 1 ? 12000 : 9000)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function DemoCaption({ children }: { children: string }) {
  return (
    <p className="mt-3 flex items-center gap-2 text-[13px] text-muted">
      <Badge>{he.landing.mockDemoTag}</Badge>
      {children}
    </p>
  );
}
