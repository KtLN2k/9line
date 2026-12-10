import { ChevronLeft, ChevronRight } from 'lucide-react';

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
}: {
  days: DayOption[];
  selected: string | null;
  onSelect: (key: string) => void;
  onPrev?: () => void;
  onNext?: () => void;
  canPrev?: boolean;
  canNext?: boolean;
  label: string;
}) {
  return (
    <div className="flex items-center gap-1">
      {onPrev && (
        <button
          type="button"
          aria-label="השבוע הקודם"
          disabled={!canPrev}
          onClick={onPrev}
          className="press flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-ink/5 disabled:opacity-30"
        >
          <ChevronRight className="icon-dir size-5" aria-hidden />
        </button>
      )}
      <fieldset className="no-scrollbar flex min-w-0 flex-1 gap-1.5 overflow-x-auto py-1">
        <legend className="sr-only">{label}</legend>
        {days.map((d) => {
          const isSel = d.key === selected;
          return (
            <button
              key={d.key}
              type="button"
              aria-pressed={isSel}
              disabled={!d.available}
              onClick={() => onSelect(d.key)}
              className={`press flex min-h-16 min-w-12 flex-1 flex-col items-center justify-center rounded-[var(--radius-control)] border text-[13px] transition-colors duration-[var(--duration-fast)] ${
                isSel
                  ? 'border-ink bg-ink text-white'
                  : d.available
                    ? 'border-line bg-white hover:border-ink/40'
                    : 'border-transparent bg-paper text-muted/70 line-through'
              }`}
            >
              <span className="font-bold">{d.weekday}</span>
              <span
                dir="ltr"
                className={isSel ? 'text-white/80' : d.isToday ? 'font-bold text-accent-hover' : 'text-muted'}
              >
                {d.date}
              </span>
              {!d.available && <span className="sr-only"> (אין זמינות)</span>}
            </button>
          );
        })}
      </fieldset>
      {onNext && (
        <button
          type="button"
          aria-label="השבוע הבא"
          disabled={!canNext}
          onClick={onNext}
          className="press flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-ink/5 disabled:opacity-30"
        >
          <ChevronLeft className="icon-dir size-5" aria-hidden />
        </button>
      )}
    </div>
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
    <fieldset className={`grid gap-2 ${columns === 4 ? 'grid-cols-3 sm:grid-cols-4' : 'grid-cols-3'}`}>
      <legend className="sr-only">{label}</legend>
      {slots.map((s) => {
        const isSel = s.key === selected;
        return (
          <button
            key={s.key}
            type="button"
            aria-pressed={isSel}
            onClick={() => onSelect(s.key)}
            className={`press min-h-11 rounded-[var(--radius-control)] border text-[15px] font-bold transition-colors duration-[var(--duration-fast)] ${
              isSel ? 'border-accent bg-accent text-ink' : 'border-line bg-white hover:border-ink/40'
            }`}
          >
            <span dir="ltr">{s.label}</span>
          </button>
        );
      })}
    </fieldset>
  );
}
