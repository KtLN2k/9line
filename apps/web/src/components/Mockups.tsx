import { formatPrice } from '@9line/shared';
import { he } from '@9line/shared/i18n';
import { CalendarDays, Check, ChevronLeft } from 'lucide-react';
import { DemoTag, Logo, StatusBadge } from './ui';

const m = he.landing.mock;

/**
 * Product illustrations built from real components. They are images of the product, not interactive:
 * screen readers get a single description; content is labeled "המחשה" visually.
 */
export function PhoneBookingMock({ className = '' }: { className?: string }) {
  return (
    <figure className={`relative ${className}`}>
      <div
        role="img"
        aria-label={`${he.landing.previewCustomerLabel} (${he.landing.mockDemoTag})`}
        className="w-[min(18rem,100%)] rounded-[2.25rem] border-[10px] border-ink bg-white shadow-[0_24px_60px_-30px_rgb(0_0_0/0.45)]"
      >
        <div aria-hidden className="overflow-hidden rounded-[1.6rem]">
          <div className="flex h-28 items-end bg-graphite p-4 text-white">
            <div>
              <p className="text-lg font-extrabold leading-tight">{m.businessName}</p>
              <p className="text-[13px] text-white/80">{m.category}</p>
            </div>
          </div>
          <div className="space-y-2 p-3">
            {m.services.map((s, i) => (
              <div
                key={s.name}
                className={`flex items-center justify-between rounded-xl border p-3 ${i === 0 ? 'border-ink' : 'border-line'}`}
              >
                <div>
                  <p className="text-[14px] font-bold">{s.name}</p>
                  <p className="text-[12px] text-muted">{he.business.minutes(s.minutes)}</p>
                </div>
                <p className="text-[14px] font-bold">{formatPrice(s.agorot)}</p>
              </div>
            ))}
            <p className="pt-1 text-[13px] font-bold">
              {m.chooseTime} · {m.dayLabel}
            </p>
            <div className="grid grid-cols-3 gap-1.5">
              {m.times.map((t) => (
                <span
                  key={t}
                  dir="ltr"
                  className={`rounded-lg py-1.5 text-center text-[13px] font-bold ${
                    t === m.selectedTime ? 'bg-accent text-ink' : 'bg-cloud text-ink'
                  }`}
                >
                  {t}
                </span>
              ))}
            </div>
            <div className="mt-2 flex h-11 items-center justify-center rounded-xl bg-ink text-[14px] font-bold text-white">
              {m.confirm}
            </div>
          </div>
        </div>
      </div>
      <figcaption className="mt-3 flex items-center gap-2 text-[13px] text-muted">
        <DemoTag>{he.landing.mockDemoTag}</DemoTag>
        {he.landing.previewCustomerLabel}
      </figcaption>
    </figure>
  );
}

export function CalendarMock({ className = '' }: { className?: string }) {
  return (
    <figure className={className}>
      <div
        role="img"
        aria-label={`${he.landing.previewOwnerLabel} (${he.landing.mockDemoTag})`}
        className="overflow-hidden rounded-[var(--radius-media)] border border-line bg-white"
      >
        <div aria-hidden className="flex">
          <div className="flex-1 p-4 sm:p-6">
            <div className="mb-4 flex items-center justify-between">
              <p className="flex items-center gap-2 text-lg font-extrabold">
                <CalendarDays className="size-5" />
                {m.calendarTitle}
              </p>
              <ChevronLeft className="icon-dir size-5 text-muted" />
            </div>
            <ol className="space-y-2">
              {m.agenda.map((a, i) => (
                <li key={a.time} className="flex items-center gap-3 rounded-xl border border-line p-3">
                  <span dir="ltr" className="w-12 shrink-0 text-[15px] font-bold">
                    {a.time}
                  </span>
                  <span className="h-8 w-1 rounded-full bg-accent" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] font-bold">{a.service}</span>
                    <span className="block text-[13px] text-muted">{a.customer}</span>
                  </span>
                  <StatusBadge status={i === 0 ? 'completed' : 'confirmed'} />
                </li>
              ))}
            </ol>
          </div>
          <div className="on-dark hidden w-40 shrink-0 flex-col gap-1 bg-ink p-4 text-[13px] text-white/80 sm:flex">
            <Logo tone="dark" className="mb-3 h-8 w-auto" />
            {[he.app.nav.today, he.app.nav.calendar, he.app.nav.bookings, he.app.nav.customers].map(
              (n, i) => (
                <span key={n} className={`rounded-md px-2 py-1.5 ${i === 0 ? 'bg-white/10 text-white' : ''}`}>
                  {i === 0 && <Check className="me-1 inline size-3.5 text-accent" />}
                  {n}
                </span>
              ),
            )}
          </div>
        </div>
      </div>
      <figcaption className="mt-3 flex items-center gap-2 text-[13px] text-muted">
        <DemoTag>{he.landing.mockDemoTag}</DemoTag>
        {he.landing.previewOwnerLabel}
      </figcaption>
    </figure>
  );
}
