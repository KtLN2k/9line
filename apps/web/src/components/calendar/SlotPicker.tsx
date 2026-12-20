import { addDays } from '@9line/shared';
import { ChevronBack, ChevronForward } from '../ui/DirIcons';

export function monthCaption(start: { year: number; month: number; day: number }) {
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

export interface DayOption {
  key: string;
  weekday: string;
  date: string;
  available: boolean;
  isToday?: boolean;
  ariaLabel: string;
}

/** Horizontal day strip. Unavailable days are disabled and say why in their accessible name. */
export function DayStrip({
  days,
  selected,
  onSelect,
  onPrev,
  onNext,
  canPrev = true,
  canNext = true,
  label,
  caption,
}: {
  days: DayOption[];
  selected: string | null;
  onSelect: (key: string) => void;
  onPrev?: () => void;
  onNext?: () => void;
  canPrev?: boolean;
  canNext?: boolean;
  label: string;
  /** Month caption: arrows move next to it and the days fill the full width (inline booking card). */
  caption?: string;
}) {
  const navButton =
    'press flex size-11 shrink-0 items-center justify-center rounded-full transition-colors duration-[var(--duration-fast)] hover:bg-ink/5 disabled:opacity-30';
  if (caption) {
    return (
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <button
            type="button"
            aria-label="השבוע הקודם"
            disabled={!canPrev}
            onClick={onPrev}
            className={navButton}
          >
            <ChevronBack className="size-5" aria-hidden />
          </button>
          <p className="text-[15px] font-bold" aria-live="polite">
            {caption}
          </p>
          <button
            type="button"
            aria-label="השבוע הבא"
            disabled={!canNext}
            onClick={onNext}
            className={navButton}
          >
            <ChevronForward className="size-5" aria-hidden />
          </button>
        </div>
        <fieldset className="grid min-w-0 grid-cols-7 gap-0.5">
          <legend className="sr-only">{label}</legend>
          {days.map((d) => (
            <DayChip key={d.key} d={d} selected={d.key === selected} onSelect={onSelect} />
          ))}
        </fieldset>
      </div>
    );
  }
  return (
    <div className="flex items-center gap-1">
      {onPrev && (
        <button
          type="button"
          aria-label="השבוע הקודם"
          disabled={!canPrev}
          onClick={onPrev}
          className={navButton}
        >
          <ChevronBack className="size-5" aria-hidden />
        </button>
      )}
      <fieldset className="no-scrollbar relative flex min-w-0 flex-1 gap-1.5 overflow-x-auto py-1">
        <legend className="sr-only">{label}</legend>
        {days.map((d) => (
          <DayChip
            key={d.key}
            d={d}
            selected={d.key === selected}
            onSelect={onSelect}
            className="min-w-12 flex-1"
          />
        ))}
      </fieldset>
      {onNext && (
        <button
          type="button"
          aria-label="השבוע הבא"
          disabled={!canNext}
          onClick={onNext}
          className={navButton}
        >
          <ChevronForward className="size-5" aria-hidden />
        </button>
      )}
    </div>
  );
}

function DayChip({
  d,
  selected,
  onSelect,
  className = '',
}: {
  d: DayOption;
  selected: boolean;
  onSelect: (key: string) => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      disabled={!d.available}
      aria-description={d.ariaLabel}
      data-demo="day"
      onClick={() => onSelect(d.key)}
      className={`press flex min-h-14 flex-col items-center justify-center rounded-[var(--radius-control)] border text-[13px] leading-tight transition-colors duration-[var(--duration-fast)] ${
        selected
          ? 'pick-in border-accent bg-accent font-bold text-on-accent'
          : d.available
            ? 'border-line bg-white hover:border-ink/40'
            : 'border-transparent bg-transparent text-muted/60'
      } ${className}`}
    >
      <span className="font-bold">{d.weekday}</span>
      <span
        dir="ltr"
        className={selected ? 'text-on-accent' : d.isToday ? 'font-bold text-accent-ink' : 'text-muted'}
      >
        {d.date}
      </span>
      {!d.available && <span className="sr-only"> (אין זמינות)</span>}
    </button>
  );
}

export function TimeSlots({
  slots,
  selected,
  onSelect,
  label,
  columns = 3,
}: {
  slots: { key: string; label: string }[];
  selected: string | null;
  onSelect: (key: string) => void;
  label: string;
  columns?: 3 | 4;
}) {
  return (
    <fieldset className={`grid gap-2 ${columns === 4 ? 'grid-cols-4' : 'grid-cols-3'}`}>
      <legend className="sr-only">{label}</legend>
      {slots.map((s) => {
        const isSel = s.key === selected;
        return (
          <button
            key={s.key}
            type="button"
            aria-pressed={isSel}
            data-demo="slot"
            onClick={() => onSelect(s.key)}
            className={`press min-h-11 rounded-[var(--radius-control)] border text-[15px] font-bold transition-colors duration-[var(--duration-fast)] ${
              isSel
                ? 'pick-in border-accent bg-accent text-on-accent shadow-[var(--shadow-cta)]'
                : 'border-line bg-white hover:border-accent/60 hover:bg-accent-soft/40'
            }`}
          >
            <span dir="ltr">{s.label}</span>
          </button>
        );
      })}
    </fieldset>
  );
}
