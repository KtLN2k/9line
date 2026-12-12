import {
  addDays,
  formatPrice,
  getZonedParts,
  type PublicBusiness,
  type PublicService,
  toIsoDate,
  weekdayOf,
} from '@9line/shared';
import { he } from '@9line/shared/i18n';
import { CalendarDays, Check, Clock, MapPin, Sparkles, User, Zap } from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { fmtMinutes, fmtTime } from '../../lib/format';
import { Ltr } from '../ui';
import { bookingBackend } from './backend';

const tb = he.booking;

/** "היום", "מחר" or "יום ג׳ 16.12", in the business's time zone. */
export function dayLabel(ms: number, tz: string): string {
  const p = getZonedParts(ms, tz);
  const today = getZonedParts(Date.now(), tz);
  const iso = toIsoDate(p);
  if (iso === toIsoDate(today)) return tb.today;
  if (iso === toIsoDate(addDays(today, 1))) return tb.tomorrow;
  return `${he.weekdaysShort[weekdayOf(p)] ?? ''} ${p.day}.${p.month}`;
}

export type DayPart = 'morning' | 'noon' | 'evening';

/** Splits a day's slots into morning (before 12), afternoon (before 17) and evening, keeping order. */
export function groupByDayPart<T extends { startsAt: number }>(
  slots: readonly T[],
  tz: string,
): { part: DayPart; slots: T[] }[] {
  const groups: Record<DayPart, T[]> = { morning: [], noon: [], evening: [] };
  for (const s of slots) {
    const h = getZonedParts(s.startsAt, tz).hour;
    groups[h < 12 ? 'morning' : h < 17 ? 'noon' : 'evening'].push(s);
  }
  return (['morning', 'noon', 'evening'] as const)
    .filter((part) => groups[part].length > 0)
    .map((part) => ({ part, slots: groups[part] }));
}

export interface TrailItem {
  key: string;
  label: string;
  value: string | null;
  current: boolean;
  onEdit?: () => void;
}

/**
 * The choices made so far, always in view at the top of the booking: each one done is a tap
 * away from being changed, the current one is marked, and the rest wait in light grey.
 */
export function BookingTrail({ items, progress }: { items: TrailItem[]; progress: string }) {
  return (
    <div className="bk-trail">
      <span className="sr-only">{progress}</span>
      <ol className="flex gap-1.5" aria-label={tb.title}>
        {items.map((it) => {
          const done = !!it.value && !it.current;
          const body = (
            <>
              <span className="flex items-center gap-1 text-[11px] font-bold tracking-wide text-muted">
                {done && <Check className="size-3 text-accent-ink" strokeWidth={3} aria-hidden />}
                {done && it.onEdit && <span className="sr-only">{tb.trailEditPrefix} </span>}
                {it.label}
              </span>
              <span className="block truncate text-[13px] font-bold leading-tight">
                {it.value ?? (it.current ? '…' : '·')}
              </span>
            </>
          );
          const cls = `bk-trail-item flex min-w-0 flex-1 flex-col items-start gap-0.5 rounded-[var(--radius-control)] border px-2.5 py-1.5 text-start ${
            it.current
              ? 'border-accent bg-accent-soft'
              : done
                ? 'border-line bg-white'
                : 'border-dashed border-line bg-transparent text-muted'
          }`;
          return (
            <li key={it.key} className="flex min-w-0 flex-1" aria-current={it.current ? 'step' : undefined}>
              {done && it.onEdit ? (
                <button type="button" onClick={it.onEdit} className={`press ${cls} hover:border-ink/40`}>
                  {body}
                </button>
              ) : (
                <span className={cls}>{body}</span>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** The first free start in the next two weeks for the chosen visit, across every staff member. */
export function useNearestSlot(b: PublicBusiness, serviceIds: readonly string[], enabled: boolean) {
  const [state, setState] = useState<{ startsAt: number } | 'none' | 'loading' | 'error'>('loading');
  const key = serviceIds.join(',');
  // biome-ignore lint/correctness/useExhaustiveDependencies: refetch per visit only
  useEffect(() => {
    if (!enabled || !key) return;
    const ctrl = new AbortController();
    setState('loading');
    const today = getZonedParts(Date.now(), b.timezone);
    bookingBackend(b)
      .weekSlots(b, { serviceIds: key.split(','), staffId: null, from: today, days: 14 }, ctrl.signal)
      .then(
        (days) => {
          const first = days.flatMap((d) => d.slots)[0];
          setState(first ? { startsAt: first.startsAt } : 'none');
        },
        (err) => {
          if ((err as Error).name === 'AbortError') return;
          setState('error');
        },
      );
    return () => ctrl.abort();
  }, [enabled, key, b.slug]);
  return state;
}

/** A one-tap shortcut to the soonest free time, shown before the customer picks a person or a day. */
export function NearestSlot({
  business: b,
  serviceIds,
  hint,
  onPick,
}: {
  business: PublicBusiness;
  serviceIds: readonly string[];
  hint?: string;
  onPick: (startsAt: number) => void;
}) {
  const s = useNearestSlot(b, serviceIds, true);
  if (s === 'none' || s === 'error') return null;
  if (s === 'loading')
    return (
      <div className="bk-nearest is-loading" role="status">
        <Zap className="size-5 shrink-0 opacity-60" aria-hidden />
        <span className="text-[14px] font-medium">{tb.nearestLoading}</span>
      </div>
    );
  return <NearestButton business={b} startsAt={s.startsAt} hint={hint} onPick={onPick} />;
}

export function NearestButton({
  business: b,
  startsAt,
  hint,
  onPick,
}: {
  business: PublicBusiness;
  startsAt: number;
  hint?: string;
  onPick: (startsAt: number) => void;
}) {
  return (
    <button type="button" className="bk-nearest press" data-demo="nearest" onClick={() => onPick(startsAt)}>
      <span className="bk-nearest-icon" aria-hidden>
        <Zap className="size-5" />
      </span>
      <span className="min-w-0 flex-1 text-start">
        <span className="block text-[12px] font-bold opacity-80">{tb.nearestTitle}</span>
        <span className="block text-[17px] font-extrabold leading-tight">
          {dayLabel(startsAt, b.timezone)} · <Ltr>{fmtTime(startsAt, b.timezone)}</Ltr>
        </span>
        {hint && <span className="block text-[12px] opacity-80">{hint}</span>}
      </span>
      <span className="bk-nearest-cta">{tb.nearestPick}</span>
    </button>
  );
}

/** Round photo of a staff member, or their initial on the page colour. */
export function StaffAvatar({
  name,
  photo,
  any = false,
  size = 'md',
}: {
  name: string;
  photo?: string | null;
  any?: boolean;
  size?: 'sm' | 'md' | 'lg';
}) {
  const dim =
    size === 'lg' ? 'size-16 text-[22px]' : size === 'sm' ? 'size-7 text-[13px]' : 'size-10 text-[16px]';
  if (photo)
    return (
      <img
        src={photo}
        alt=""
        width={64}
        height={64}
        loading="lazy"
        className={`${dim} shrink-0 rounded-full object-cover ring-2 ring-white`}
      />
    );
  return (
    <span
      aria-hidden
      className={`${dim} flex shrink-0 items-center justify-center rounded-full font-extrabold ${
        any ? 'bg-ink text-white' : 'bg-accent-soft text-accent-ink'
      }`}
    >
      {any ? <Sparkles className="size-1/2" /> : name.slice(0, 1)}
    </span>
  );
}

function Row({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-3">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-white text-accent-ink shadow-[var(--shadow-card)]">
        {icon}
      </span>
      <p className="min-w-0">
        <span className="block text-[12px] font-bold text-muted">{label}</span>
        <span className="block text-[15px] font-bold leading-snug">{children}</span>
      </p>
    </div>
  );
}

/** The visit at a glance: what, with whom, when and where, with the total price set apart. */
export function BookingSummary({
  business: b,
  service,
  staffName,
  startsAt,
  compact = false,
}: {
  business: PublicBusiness;
  service: Pick<PublicService, 'name' | 'durationMinutes' | 'priceAgorot' | 'priceIsFrom'>;
  staffName: string | null | undefined;
  startsAt: number;
  compact?: boolean;
}) {
  const where = [b.address, b.city].filter(Boolean).join(', ');
  return (
    <div className="bk-summary">
      <div className={`flex flex-col ${compact ? 'gap-2.5' : 'gap-3.5'}`}>
        <Row icon={<Sparkles className="size-4" aria-hidden />} label={tb.summaryService}>
          {service.name}
          <span className="font-medium text-muted"> · {fmtMinutes(service.durationMinutes)}</span>
        </Row>
        {staffName && (
          <Row icon={<User className="size-4" aria-hidden />} label={tb.summaryStaff}>
            {staffName}
          </Row>
        )}
        <Row icon={<CalendarDays className="size-4" aria-hidden />} label={tb.summaryWhen}>
          {dayLabel(startsAt, b.timezone)} · <Ltr>{fmtTime(startsAt, b.timezone)}</Ltr>
          <span className="inline-flex items-center gap-1 font-medium text-muted">
            {' '}
            <Clock className="ms-1 size-3.5" aria-hidden />
            {fmtMinutes(service.durationMinutes)}
          </span>
        </Row>
        {!compact && where && (
          <Row icon={<MapPin className="size-4" aria-hidden />} label={tb.summaryWhere}>
            <span className="font-medium">{where}</span>
          </Row>
        )}
      </div>
      <div className="bk-summary-total">
        <span className="text-[13px] font-bold text-muted">{tb.total}</span>
        <span className="text-[20px] font-extrabold">
          {service.priceIsFrom && (
            <span className="text-[13px] font-medium text-muted">{he.business.priceFrom}</span>
          )}
          {formatPrice(service.priceAgorot)}
        </span>
      </div>
    </div>
  );
}
