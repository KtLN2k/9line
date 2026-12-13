import { type ReactNode, useEffect, useRef } from 'react';
import { type BookingStatus, StatusBadge } from '../ui';

export interface GridDay {
  key: string;
  /** e.g. "א׳" */
  weekday: string;
  /** e.g. "26.1" */
  date: string;
  isToday?: boolean;
  isClosed?: boolean;
}

export interface GridEvent {
  id: string;
  dayKey: string;
  /** minutes from local midnight */
  start: number;
  end: number;
  title: string;
  subtitle?: string;
  status?: BookingStatus;
  kind?: 'booking' | 'block';
  highlight?: boolean;
}

interface WeekGridProps {
  days: GridDay[];
  events: GridEvent[];
  startHour: number;
  endHour: number;
  /** px per hour */
  hourHeight?: number;
  onEventClick?: (e: GridEvent) => void;
  onSlotClick?: (dayKey: string, minute: number) => void;
  label: string;
  renderEvent?: (e: GridEvent) => ReactNode;
  /** Where "now" is, to draw the current-time line (only when that day is shown). */
  now?: { dayKey: string; minute: number };
  /** Makes the hours scroll inside the grid (header stays put), e.g. "calc(100dvh - 15rem)". */
  maxHeight?: string;
  /** Minute of the day to open at when today is not in range (e.g. the opening hour). */
  scrollToMinute?: number;
  closingMinute?: number;
}

const hhmm = (m: number) =>
  `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/**
 * Hours × days grid. In RTL the first day (Sunday) sits on the right, time labels on the start side.
 * Events are buttons when clickable, so the grid is fully keyboard-operable.
 */
export function WeekGrid({
  days,
  events,
  startHour,
  endHour,
  hourHeight = 52,
  onEventClick,
  onSlotClick,
  label,
  renderEvent,
  now,
  maxHeight,
  scrollToMinute,
  closingMinute,
}: WeekGridProps) {
  const showNow = !!now && now.minute >= startHour * 60 && now.minute <= endHour * 60;
  const scroller = useRef<HTMLDivElement>(null);
  const active =
    now &&
    showNow &&
    days.some((d) => d.key === now.dayKey) &&
    now.minute >= (scrollToMinute ?? 0) &&
    now.minute < (closingMinute ?? 1440);
  const focusMinute = active ? now.minute : scrollToMinute;
  const rangeKey = days.map((d) => d.key).join();
  // Inside a scroll box, open at the current time (or the opening hour) instead of midnight.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only when another range is shown
  useEffect(() => {
    const el = scroller.current;
    if (!el || maxHeight == null || focusMinute == null) return;
    // Keep up to half an hour of context before opening, even on tall displays.
    const first = Math.max((scrollToMinute ?? 0) - 30, focusMinute - (el.clientHeight / hourHeight) * 20);
    el.scrollTop = Math.max(0, ((first - startHour * 60) / 60) * hourHeight);
  }, [rangeKey, maxHeight != null]);
  const hours = Array.from({ length: endHour - startHour }, (_, i) => startHour + i);
  const height = hours.length * hourHeight;
  const top = (m: number) => ((m - startHour * 60) / 60) * hourHeight;

  return (
    <section
      aria-label={label}
      className="min-w-0 overflow-hidden rounded-[var(--radius-card)] border border-line/70 bg-white shadow-card"
    >
      <div
        className="grid border-b border-line"
        style={{ gridTemplateColumns: `3.25rem repeat(${days.length}, minmax(0, 1fr))` }}
      >
        <span aria-hidden />
        {days.map((d) => (
          <div
            key={d.key}
            aria-current={d.isToday ? 'date' : undefined}
            className={`flex flex-col items-center gap-0.5 border-s border-line py-2 text-[13px] ${d.isToday ? 'bg-accent-soft' : ''}`}
          >
            <span className={`font-bold ${d.isClosed ? 'text-muted' : ''}`}>{d.weekday}</span>
            <span
              dir="ltr"
              className={d.isToday ? 'rounded-full bg-accent px-1.5 font-bold text-on-accent' : 'text-muted'}
            >
              {d.date}
            </span>
          </div>
        ))}
      </div>
      <div
        ref={scroller}
        className={maxHeight ? 'overflow-y-auto overscroll-contain' : ''}
        style={{ maxHeight }}
      >
        <div
          className="grid"
          style={{ gridTemplateColumns: `3.25rem repeat(${days.length}, minmax(0, 1fr))` }}
        >
          <div className="relative" style={{ height }} aria-hidden>
            {hours.map((h, i) => (
              <span
                key={h}
                dir="ltr"
                className="absolute start-1.5 -translate-y-1/2 text-[11px] text-muted"
                style={{ top: i * hourHeight + (i === 0 ? 8 : 0) }}
              >
                {hhmm(h * 60)}
              </span>
            ))}
          </div>
          {days.map((d) => (
            <div
              key={d.key}
              className={`relative border-s border-line ${d.isToday ? 'bg-accent-soft/50' : ''} ${d.isClosed ? 'bg-paper' : ''}`}
              style={{
                height,
                backgroundImage: `repeating-linear-gradient(to bottom, transparent 0, transparent ${hourHeight - 1}px, var(--color-line) ${hourHeight - 1}px, var(--color-line) ${hourHeight}px)`,
              }}
            >
              {onSlotClick &&
                hours.map((h) => (
                  <button
                    key={h}
                    type="button"
                    aria-label={`תור חדש ב${d.weekday} ${d.date} בשעה ${hhmm(h * 60)}`}
                    onClick={() => onSlotClick(d.key, h * 60)}
                    className="absolute inset-x-0 opacity-0 hover:bg-ink/4 hover:opacity-100 focus-visible:opacity-100"
                    style={{ top: (h - startHour) * hourHeight, height: hourHeight }}
                  />
                ))}
              {showNow && now?.dayKey === d.key && (
                <div
                  aria-hidden
                  data-now-line
                  className="pointer-events-none absolute inset-x-0 h-0.5 bg-accent"
                  style={{ top: top(now.minute) }}
                >
                  <span className="absolute -start-1 -top-[5px] size-3 rounded-full bg-accent ring-2 ring-white" />
                </div>
              )}
              {events
                .filter((e) => e.dayKey === d.key && e.end > startHour * 60 && e.start < endHour * 60)
                .map((e) => {
                  const style = {
                    top: Math.max(0, top(e.start)) + 1,
                    height: Math.max(22, top(Math.min(e.end, endHour * 60)) - Math.max(0, top(e.start)) - 2),
                  };
                  const tone =
                    e.kind === 'block'
                      ? 'bg-[repeating-linear-gradient(135deg,#f0f0ee_0,#f0f0ee_6px,#e6e6e4_6px,#e6e6e4_12px)] text-muted'
                      : e.highlight
                        ? 'bg-accent text-on-accent'
                        : e.status === 'canceled'
                          ? 'bg-white text-muted line-through border border-dashed border-line'
                          : e.status === 'completed'
                            ? 'bg-paper text-ink/75 border-s-[3px] border-success'
                            : e.status === 'no_show'
                              ? 'bg-white text-muted border border-line border-s-[3px] border-s-warning'
                              : 'bg-accent-soft text-ink border-s-[3px] border-accent';
                  const compact = ((Math.min(e.end, endHour * 60) - e.start) / 60) * hourHeight < 40;
                  const content = renderEvent ? (
                    renderEvent(e)
                  ) : compact ? (
                    <span
                      key="compact"
                      className="flex items-center gap-1 truncate text-[12px] leading-tight"
                    >
                      <span dir="ltr" className="font-bold">
                        {hhmm(e.start)}
                      </span>
                      <span className="truncate font-bold">{e.title}</span>
                    </span>
                  ) : (
                    <>
                      <span dir="ltr" className="block text-[11px] font-bold">
                        {hhmm(e.start)}
                      </span>
                      <span className="block truncate text-[12px] font-bold">{e.title}</span>
                      {e.subtitle && (
                        <span className="block truncate text-[11px] opacity-80">{e.subtitle}</span>
                      )}
                      {e.status && e.status !== 'confirmed' && !e.highlight && (
                        <span className="mt-0.5 block">
                          <StatusBadge status={e.status} />
                        </span>
                      )}
                    </>
                  );
                  const cls = `absolute inset-x-1 z-10 overflow-hidden rounded-md px-1.5 py-1 text-start ${tone}`;
                  return onEventClick ? (
                    <button
                      key={e.id}
                      type="button"
                      className={`${cls} press hover:brightness-95`}
                      style={style}
                      onClick={() => onEventClick(e)}
                    >
                      {content}
                    </button>
                  ) : (
                    <div key={e.id} className={cls} style={style}>
                      {content}
                    </div>
                  );
                })}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
