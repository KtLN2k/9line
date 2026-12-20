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
import type { ReactNode } from 'react';
import { fmtMinutes, fmtTime } from '../../lib/format';
import { Ltr } from '../ui';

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
      <ol className="flex min-h-10 gap-2" aria-label={tb.title}>
        {items.map((it) => {
          const done = !!it.value && !it.current;
          const body = (
            <>
              <span className="flex shrink-0 items-center gap-1 text-xs font-bold tracking-wide text-muted">
                {done && <Check className="size-3 text-accent-ink" strokeWidth={3} aria-hidden />}
                {done && it.onEdit && <span className="sr-only">{tb.trailEditPrefix} </span>}
                {it.label}
              </span>
              <span className="block min-w-0 truncate text-[13px] font-bold leading-tight">
                {it.value ?? ''}
              </span>
            </>
          );
          const cls = `flex min-w-0 flex-1 items-center gap-1 border-b-2 py-1 text-start transition-colors ${it.current ? 'border-accent' : 'border-line'}`;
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

/** Shared by the mobile sheet and the desktop schedule. Only uploaded photos get an avatar. */
export function StaffPicker({
  staff,
  value,
  onChange,
}: {
  staff: PublicBusiness['staff'];
  value: string | null;
  onChange: (id: string | null) => void;
}) {
  return (
    <fieldset className="min-w-0">
      <legend className="text-sm font-bold">{tb.chooseStaff}</legend>
      <div className="flex flex-wrap gap-x-3 max-[360px]:gap-x-1.5 max-h-24 overflow-y-auto">
        {[{ id: null, name: tb.anyStaff, photo: null, title: tb.anyStaffHint }, ...staff].map((person) => (
          <button
            key={person.id ?? 'any'}
            data-demo={person.id ? 'provider' : undefined}
            type="button"
            aria-pressed={person.id === value}
            title={person.title ?? undefined}
            onClick={() => {
              if (value !== person.id) onChange(person.id);
            }}
            className="flex max-w-full min-h-11 items-center gap-1.5 border-b-2 border-transparent px-0.5 text-[15px] max-[360px]:text-sm font-semibold text-muted transition-colors hover:text-ink aria-pressed:border-accent aria-pressed:text-accent-ink"
          >
            {person.photo && <StaffAvatar photo={person.photo} name={person.name} size="sm" />}
            <span className="min-w-0 wrap-anywhere">{person.name}</span>
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export function NearestButton({
  business: b,
  startsAt,
  onPick,
}: {
  business: PublicBusiness;
  startsAt: number;
  onPick: (startsAt: number) => void;
}) {
  return (
    <button
      type="button"
      className="flex min-h-11 items-center gap-2 border-y border-line text-sm font-semibold text-accent-ink transition-colors hover:bg-accent-soft"
      data-demo="nearest"
      onClick={() => onPick(startsAt)}
    >
      <Zap className="size-4 shrink-0" aria-hidden />
      <span>{tb.nearestTitle}</span>
      <span className="ms-auto font-bold">
        {dayLabel(startsAt, b.timezone)} · <Ltr>{fmtTime(startsAt, b.timezone)}</Ltr>
      </span>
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
      <span className="flex shrink-0 items-center text-accent-ink">{icon}</span>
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
  if (compact)
    return (
      <div className="border-b border-line pb-3 text-sm wrap-anywhere">
        <p className="font-bold">
          {service.name}
          {staffName && <> · {staffName}</>}
        </p>
        <p className="text-muted">
          {dayLabel(startsAt, b.timezone)} · <Ltr>{fmtTime(startsAt, b.timezone)}</Ltr> ·{' '}
          {fmtMinutes(service.durationMinutes)} · {service.priceIsFrom && he.business.priceFrom}
          {formatPrice(service.priceAgorot)}
        </p>
      </div>
    );
  return (
    <div className="bk-summary">
      <div className="flex flex-col gap-3.5">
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
        {where && (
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
