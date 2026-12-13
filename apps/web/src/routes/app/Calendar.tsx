import {
  addDays,
  getZonedParts,
  type LocalDate,
  parseIsoDate,
  startOfLocalDayUtc,
  startOfWeek,
  toIsoDate,
  weekdayOf,
} from '@9line/shared';
import { he } from '@9line/shared/i18n';
import { Ban, Plus } from 'lucide-react';
import { type PointerEvent, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { type GridEvent, WeekGrid } from '../../components/calendar/WeekGrid';
import {
  type BookingStatus,
  Button,
  Dialog,
  ErrorState,
  Ltr,
  Select,
  Skeleton,
  StatusBadge,
} from '../../components/ui';
import { ChevronBack, ChevronForward } from '../../components/ui/DirIcons';
import { api } from '../../lib/api';
import { fmtTime, todayLocal } from '../../lib/format';
import { useToast } from '../../lib/toast';
import { useLoad } from '../../lib/useLoad';
import { useIsNarrow } from '../../lib/useNarrow';
import { useTitle } from '../../lib/useTitle';
import { bizPath, useBusiness } from './BusinessContext';
import { BlockDialog, BookingDetailDialog, NewBookingDialog } from './bookingDialogs';
import { describeFailure, PageHeader } from './kit';

type View = 'day' | 'week' | 'month';

interface CalBooking {
  id: string;
  startsAt: number;
  endsAt: number;
  status: BookingStatus;
  serviceName: string;
  staffId: string;
  priceAgorot: number;
  customerName: string;
  customerPhone: string | null;
}
interface CalBlock {
  id: string;
  staffId: string | null;
  startsAt: number;
  endsAt: number;
  reason: string | null;
}
interface CalData {
  bookings: CalBooking[];
  blocks: CalBlock[];
  hours: { weekday: number; startMinute: number; endMinute: number }[];
  exceptions: { kind: string; startsAt: number; endsAt: number }[];
}

function rangeFor(view: View, anchor: LocalDate): LocalDate[] {
  if (view === 'day') return [anchor];
  if (view === 'week') {
    const s = startOfWeek(anchor);
    return Array.from({ length: 7 }, (_, i) => addDays(s, i));
  }
  const first = { year: anchor.year, month: anchor.month, day: 1 };
  const s = startOfWeek(first);
  const nextMonth =
    anchor.month === 12
      ? { year: anchor.year + 1, month: 1, day: 1 }
      : { year: anchor.year, month: anchor.month + 1, day: 1 };
  const days: LocalDate[] = [];
  for (let d = s; toIsoDate(d) < toIsoDate(nextMonth) || weekdayOf(d) !== 0; d = addDays(d, 1)) days.push(d);
  return days;
}

const dm = (d: LocalDate) => `${d.day}.${d.month}`;

export function CalendarPage() {
  const { bundle } = useBusiness();
  const toast = useToast();
  useTitle(`${he.app.nav.calendar} · 9line`);
  const tz = bundle.business.timezone;
  const narrow = useIsNarrow();
  const [params, setParams] = useSearchParams();
  const view: View = (params.get('view') as View) || (narrow ? 'day' : 'week');
  const anchor = parseIsoDate(params.get('date') ?? '') ?? todayLocal(tz);
  const [status, setStatus] = useState<'all' | BookingStatus>('all');
  const staffList = bundle.staff.filter((s) => s.isActive);
  const [staffId, setStaffId] = useState<string>('all');
  const anchorIso = toIsoDate(anchor);
  const days = useMemo(() => rangeFor(view, parseIsoDate(anchorIso) as LocalDate), [view, anchorIso]);
  // On a phone the day view also loads its week, for the day strip's counts.
  const agenda = view === 'day' && narrow;
  const fetchDays = useMemo(
    () => (agenda ? rangeFor('week', parseIsoDate(anchorIso) as LocalDate) : days),
    [agenda, anchorIso, days],
  );
  const from = startOfLocalDayUtc(fetchDays[0] as LocalDate, tz);
  const to = startOfLocalDayUtc(addDays(fetchDays[fetchDays.length - 1] as LocalDate, 1), tz);
  const { data, error, loading, reload } = useLoad(
    (signal) => api<CalData>(bizPath(bundle, `/calendar?from=${from}&to=${to}`), { signal }),
    [from, to],
  );
  const [openBooking, setOpenBooking] = useState<string | null>(null);
  const [creating, setCreating] = useState<{ date?: string; minute?: number } | null>(null);
  const [blocking, setBlocking] = useState(false);
  const [openBlock, setOpenBlock] = useState<CalBlock | null>(null);
  const today = toIsoDate(todayLocal(tz));

  const go = (next: Partial<{ view: View; date: string }>) => {
    const p = new URLSearchParams(params);
    if (next.view) p.set('view', next.view);
    if (next.date) p.set('date', next.date);
    setParams(p, { replace: true });
  };
  const step = (dir: -1 | 1) => {
    if (view === 'day') go({ date: toIsoDate(addDays(anchor, dir)) });
    else if (view === 'week') go({ date: toIsoDate(addDays(anchor, 7 * dir)) });
    else {
      const m = anchor.month + dir;
      go({
        date: toIsoDate({
          year: anchor.year + (m > 12 ? 1 : m < 1 ? -1 : 0),
          month: ((m + 11) % 12) + 1,
          day: 1,
        }),
      });
    }
  };

  const byStaff = <T extends { staffId: string | null }>(x: T) =>
    staffId === 'all' || x.staffId === null || x.staffId === staffId;
  const bookings = (data?.bookings ?? []).filter(
    (b) => (status === 'all' || b.status === status) && byStaff(b),
  );
  const blocks = status === 'all' ? (data?.blocks ?? []).filter(byStaff) : [];
  const nowParts = getZonedParts(Date.now(), tz);
  const nowAt = { dayKey: toIsoDate(nowParts), minute: nowParts.hour * 60 + nowParts.minute };
  const local = (ms: number) => {
    const p = getZonedParts(ms, tz);
    return { key: toIsoDate(p), minute: p.hour * 60 + p.minute };
  };
  const events: GridEvent[] = [
    ...bookings.map((b) => {
      const s = local(b.startsAt);
      const e = local(b.endsAt);
      return {
        id: b.id,
        dayKey: s.key,
        start: s.minute,
        end: e.key === s.key ? e.minute : 1440,
        title: b.customerName,
        subtitle: b.serviceName,
        status: b.status,
        kind: 'booking' as const,
      };
    }),
    ...blocks.map((b) => {
      const s = local(b.startsAt);
      const e = local(b.endsAt);
      return {
        id: `block:${b.id}`,
        dayKey: s.key,
        start: s.minute,
        end: e.key === s.key ? e.minute : 1440,
        title: b.reason || he.app.blockTime,
        kind: 'block' as const,
      };
    }),
  ];
  const hours = data?.hours ?? [];
  // The grid shows the whole day in a scroll box that opens at now, or else at the opening hour.
  const visibleHours = hours.filter((h) => days.some((d) => weekdayOf(d) === h.weekday));
  const open = visibleHours.length ? Math.min(...visibleHours.map((h) => h.startMinute)) : 8 * 60;
  const minStart = Math.min(open, ...events.filter((e) => e.kind === 'booking').map((e) => e.start));
  const close = Math.max(open + 60, ...visibleHours.map((h) => h.endMinute), ...events.map((e) => e.end));
  const closedDay = (d: LocalDate) => !hours.some((h) => h.weekday === weekdayOf(d));

  const title =
    view === 'month'
      ? new Intl.DateTimeFormat('he-IL', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
          Date.UTC(anchor.year, anchor.month - 1, 15),
        )
      : view === 'week'
        ? `${dm(days[0] as LocalDate)} – ${dm(days[6] as LocalDate)}`
        : new Intl.DateTimeFormat('he-IL', {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
            timeZone: 'UTC',
          }).format(Date.UTC(anchor.year, anchor.month - 1, anchor.day, 12));

  async function removeBlock(b: CalBlock) {
    try {
      await api(bizPath(bundle, `/blocks/${b.id}`), { method: 'DELETE' });
      toast('החסימה הוסרה');
      setOpenBlock(null);
      reload();
    } catch (err) {
      toast(describeFailure(err).form, 'error');
    }
  }

  return (
    <>
      <PageHeader
        title={he.app.nav.calendar}
        actions={
          <>
            <Button variant="secondary" onClick={() => setBlocking(true)}>
              <Ban className="size-4" aria-hidden />
              {he.app.blockTime}
            </Button>
            <Button
              variant="primary"
              onClick={() => setCreating({ date: view === 'day' ? toIsoDate(anchor) : undefined })}
            >
              <Plus className="size-5" aria-hidden />
              {he.app.newBooking}
            </Button>
          </>
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label={he.app.prev}
            onClick={() => step(-1)}
            className="press flex size-11 items-center justify-center rounded-full bg-white shadow-card hover:bg-accent-soft"
          >
            <ChevronBack className="size-5" aria-hidden />
          </button>
          <button
            type="button"
            aria-label={he.app.next}
            onClick={() => step(1)}
            className="press flex size-11 items-center justify-center rounded-full bg-white shadow-card hover:bg-accent-soft"
          >
            <ChevronForward className="size-5" aria-hidden />
          </button>
          <Button variant="secondary" size="sm" onClick={() => go({ date: today })}>
            {he.app.goToday}
          </Button>
        </div>
        <h2
          className="order-first w-full text-[17px] font-extrabold sm:order-none sm:w-auto sm:min-w-0 sm:flex-1"
          aria-live="polite"
        >
          {title}
        </h2>
        <fieldset className="flex rounded-full bg-white p-1 shadow-card">
          <legend className="sr-only">תצוגה</legend>
          {(['day', 'week', 'month'] as View[]).map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={view === v}
              onClick={() => go({ view: v })}
              className={`min-h-9 rounded-full px-4 text-[14px] font-bold transition-colors duration-[var(--duration-fast)] ${view === v ? 'bg-accent text-white shadow-cta' : 'text-ink/70 hover:bg-accent-soft'}`}
            >
              {he.app[v]}
            </button>
          ))}
        </fieldset>
        <label className="sr-only" htmlFor="cal-status">
          {he.app.filters.status}
        </label>
        {staffList.length > 1 && (
          <>
            <label className="sr-only" htmlFor="cal-staff">
              {he.app.filters.staff}
            </label>
            <Select
              id="cal-staff"
              className="!min-h-10 !w-auto text-[14px]"
              value={staffId}
              onChange={(e) => setStaffId(e.target.value)}
            >
              <option value="all">{he.app.filters.allStaff}</option>
              {staffList.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.displayName}
                </option>
              ))}
            </Select>
          </>
        )}
        <Select
          id="cal-status"
          className="!min-h-10 !w-auto text-[14px]"
          value={status}
          onChange={(e) => setStatus(e.target.value as typeof status)}
        >
          <option value="all">{he.app.filters.all}</option>
          <option value="confirmed">מאושרים</option>
          <option value="completed">הושלמו</option>
          <option value="canceled">בוטלו</option>
          <option value="no_show">לא הגיעו</option>
        </Select>
      </div>

      {error && <ErrorState message={error.message} onRetry={reload} offline={error.code === 'OFFLINE'} />}
      {loading && !data && <Skeleton className="h-[28rem] w-full rounded-[var(--radius-card)]" />}
      {data && view !== 'month' && (
        <div className={loading ? 'opacity-60 transition-opacity' : ''}>
          {agenda ? (
            <>
              <DayStrip
                days={fetchDays}
                selected={anchorIso}
                today={today}
                counts={countByDay(bookings, tz)}
                closed={closedDay}
                onPick={(d) => go({ date: d })}
              />
              <Swipe onPrev={() => step(-1)} onNext={() => step(1)}>
                <DayAgenda
                  key={anchorIso}
                  dayKey={anchorIso}
                  bookings={bookings}
                  blocks={blocks}
                  tz={tz}
                  now={anchorIso === today ? Date.now() : null}
                  onOpen={setOpenBooking}
                  onOpenBlock={setOpenBlock}
                  closed={closedDay(anchor)}
                />
              </Swipe>
            </>
          ) : (
            <div className="relative overflow-x-auto">
              <div className={view === 'week' ? 'min-w-[44rem]' : ''}>
                <WeekGrid
                  label={title}
                  days={days.map((d) => ({
                    key: toIsoDate(d),
                    weekday:
                      view === 'day'
                        ? (he.weekdays[weekdayOf(d)] ?? '')
                        : (he.weekdaysShort[weekdayOf(d)] ?? ''),
                    date: dm(d),
                    isToday: toIsoDate(d) === today,
                    isClosed: closedDay(d),
                  }))}
                  events={events}
                  startHour={0}
                  endHour={24}
                  hourHeight={view === 'day' ? 64 : 52}
                  maxHeight="max(26rem, calc(100dvh - 15rem))"
                  scrollToMinute={minStart}
                  closingMinute={close}
                  onEventClick={(e) => {
                    if (e.kind === 'block')
                      setOpenBlock(data.blocks.find((b) => `block:${b.id}` === e.id) ?? null);
                    else setOpenBooking(e.id);
                  }}
                  onSlotClick={(dayKey, minute) => setCreating({ date: dayKey, minute })}
                  now={nowAt}
                />
              </div>
            </div>
          )}
        </div>
      )}
      {data && view === 'month' && (
        <MonthGrid
          days={days}
          anchor={anchor}
          bookings={bookings}
          tz={tz}
          today={today}
          onPick={(d) => go({ view: 'day', date: d })}
        />
      )}

      <BookingDetailDialog
        bundle={bundle}
        bookingId={openBooking}
        onClose={() => setOpenBooking(null)}
        onChanged={reload}
      />
      {creating && (
        <NewBookingDialog
          bundle={bundle}
          open
          initial={creating}
          onClose={() => setCreating(null)}
          onCreated={reload}
        />
      )}
      {blocking && (
        <BlockDialog
          bundle={bundle}
          open
          initialDate={toIsoDate(anchor)}
          onClose={() => setBlocking(false)}
          onCreated={reload}
        />
      )}
      <Dialog
        open={!!openBlock}
        onClose={() => setOpenBlock(null)}
        title={he.app.blockTime}
        variant="modal"
        size="sm"
        footer={
          <>
            <Button variant="danger" onClick={() => openBlock && void removeBlock(openBlock)}>
              {he.app.block.remove}
            </Button>
            <Button variant="ghost" onClick={() => setOpenBlock(null)}>
              סגירה
            </Button>
          </>
        }
      >
        {openBlock && (
          <p>
            <Ltr className="font-bold">{`${fmtTime(openBlock.startsAt, tz)}–${fmtTime(openBlock.endsAt, tz)}`}</Ltr>
            {openBlock.reason && ` · ${openBlock.reason}`}
          </p>
        )}
      </Dialog>
    </>
  );
}

function countByDay(bookings: CalBooking[], tz: string) {
  const m = new Map<string, number>();
  for (const b of bookings) {
    if (b.status === 'canceled') continue;
    const k = toIsoDate(getZonedParts(b.startsAt, tz));
    m.set(k, (m.get(k) ?? 0) + 1);
  }
  return m;
}

/** A week of days to jump between, with how many bookings each has. */
function DayStrip({
  days,
  selected,
  today,
  counts,
  closed,
  onPick,
}: {
  days: LocalDate[];
  selected: string;
  today: string;
  counts: Map<string, number>;
  closed: (d: LocalDate) => boolean;
  onPick: (iso: string) => void;
}) {
  return (
    <fieldset className="day-band mb-4 grid grid-cols-7 gap-1 rounded-[var(--radius-card)] p-1.5">
      <legend className="sr-only">{he.app.calendarDays}</legend>
      {days.map((d) => {
        const k = toIsoDate(d);
        const n = counts.get(k) ?? 0;
        const on = k === selected;
        return (
          <button
            key={k}
            type="button"
            aria-pressed={on}
            onClick={() => onPick(k)}
            className={`press flex min-h-[4.5rem] flex-col items-center justify-center gap-1 rounded-full text-[12px] transition-[background-color,color,box-shadow] duration-[var(--duration-normal)] ${
              on
                ? 'bg-white text-accent-ink shadow-[0_10px_20px_-10px_rgb(21_25_54/0.55)]'
                : k === today
                  ? 'text-white ring-2 ring-white/45 ring-inset'
                  : 'text-white'
            } ${closed(d) && !on ? 'text-white/75' : ''}`}
          >
            <span className="font-medium">{he.weekdaysShort[weekdayOf(d)]}</span>
            <span className="text-[17px] leading-none font-extrabold tabular-nums">{d.day}</span>
            <span
              aria-hidden
              className={`size-1.5 rounded-full ${n ? (on ? 'bg-accent' : 'bg-white') : 'bg-transparent'}`}
            />
            <span className="sr-only">
              {`.${d.month}`}
              {n ? `, ${n} תורים` : ''}
              {k === today ? ', היום' : ''}
            </span>
          </button>
        );
      })}
    </fieldset>
  );
}

/**
 * Horizontal swipe to change day. Only a clearly sideways gesture counts, so vertical scrolling
 * is untouched (touch-action keeps panning native). In RTL the next day sits to the left: a
 * left-to-right swipe brings it in, like turning a page.
 */
function Swipe({
  onPrev,
  onNext,
  children,
}: {
  onPrev: () => void;
  onNext: () => void;
  children: React.ReactNode;
}) {
  const start = useRef<{ x: number; y: number; id: number } | null>(null);
  const down = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') return;
    start.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
  };
  const up = (e: PointerEvent) => {
    const s = start.current;
    start.current = null;
    if (!s || s.id !== e.pointerId) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    if (dx > 0) onNext();
    else onPrev();
  };
  return (
    <div
      className="touch-pan-y"
      onPointerDown={down}
      onPointerUp={up}
      onPointerCancel={() => {
        start.current = null;
      }}
    >
      {children}
    </div>
  );
}

function DayAgenda({
  dayKey,
  bookings,
  blocks,
  tz,
  now,
  onOpen,
  onOpenBlock,
  closed,
}: {
  dayKey: string;
  bookings: CalBooking[];
  blocks: CalBlock[];
  tz: string;
  /** Set when the day is today: marks "now" and the next booking. */
  now: number | null;
  onOpen: (id: string) => void;
  onOpenBlock: (b: CalBlock) => void;
  closed: boolean;
}) {
  const inDay = (ms: number) => toIsoDate(getZonedParts(ms, tz)) === dayKey;
  const items = [
    ...bookings.filter((b) => inDay(b.startsAt)).map((b) => ({ kind: 'b' as const, at: b.startsAt, b })),
    ...blocks.filter((x) => inDay(x.startsAt)).map((x) => ({ kind: 'x' as const, at: x.startsAt, x })),
  ].sort((a, b) => a.at - b.at);
  if (items.length === 0)
    return (
      <p className="animate-[fade-in_var(--duration-base)_ease-out] rounded-[var(--radius-card)] border border-dashed border-field/50 bg-white p-8 text-center text-muted">
        {closed ? 'העסק סגור ביום הזה.' : he.app.emptyTitle}
      </p>
    );
  const nextId =
    now == null
      ? null
      : bookings.find((b) => inDay(b.startsAt) && b.status === 'confirmed' && b.endsAt > now)?.id;
  const nowIndex = now == null ? -1 : items.findIndex((it) => it.at >= now);
  const nowLine = (
    <li
      key="now"
      aria-hidden
      className="tl-now flex items-center gap-2 py-0.5 text-[12px] font-bold text-pink"
    >
      <Ltr className="w-[3.25rem] shrink-0">{fmtTime(now ?? 0, tz)}</Ltr>
      <span className="size-2.5 shrink-0 rounded-full bg-pink ring-4 ring-pink-soft" />
      <span className="h-0.5 flex-1 rounded-full bg-pink" />
    </li>
  );
  return (
    <ul className="timeline animate-[fade-in_var(--duration-base)_ease-out]" data-agenda>
      {items.flatMap((it, i) => {
        const row =
          it.kind === 'b' ? (
            <li key={it.b.id} className="tl-item">
              <span className="tl-time" aria-hidden>
                <Ltr className="block">{fmtTime(it.b.startsAt, tz)}</Ltr>
                <Ltr className="block text-[12px] font-medium text-muted">{fmtTime(it.b.endsAt, tz)}</Ltr>
              </span>
              <span aria-hidden className="tl-dot" data-active={it.b.id === nextId || undefined} />
              <button
                type="button"
                onClick={() => onOpen(it.b.id)}
                className={`tap flex min-h-16 min-w-0 items-center gap-3 rounded-[1.25rem] p-3.5 text-start ${
                  it.b.id === nextId ? 'hero-card text-white' : 'bg-white shadow-card hover:bg-accent-soft/60'
                } ${it.b.status === 'canceled' || it.b.status === 'no_show' ? 'opacity-70' : ''}`}
              >
                <span
                  aria-hidden
                  className={`flex size-10 shrink-0 items-center justify-center rounded-xl text-[15px] font-extrabold ${
                    it.b.id === nextId
                      ? 'bg-white/20 text-white'
                      : it.b.status === 'completed'
                        ? 'bg-[#e7f6ee] text-success'
                        : it.b.status === 'no_show'
                          ? 'bg-[#fff1dc] text-warning'
                          : it.b.status === 'canceled'
                            ? 'bg-paper text-muted'
                            : 'bg-pink-soft text-pink'
                  }`}
                >
                  {[...it.b.customerName.trim()][0] ?? '•'}
                </span>
                <span className="min-w-0 flex-1">
                  {/* The time column beside the card is visual; the card itself says when. */}
                  <Ltr className="sr-only">{`${fmtTime(it.b.startsAt, tz)}–${fmtTime(it.b.endsAt, tz)} `}</Ltr>
                  <span
                    className={`block truncate font-bold ${it.b.status === 'canceled' ? 'text-muted line-through' : ''}`}
                  >
                    {it.b.customerName}
                  </span>
                  <span
                    className={`block truncate text-[14px] ${it.b.id === nextId ? 'text-white/90' : 'text-muted'}`}
                  >
                    {it.b.serviceName}
                  </span>
                </span>
                {it.b.id === nextId ? (
                  <span className="rounded-full bg-white px-2.5 py-0.5 text-[12px] font-bold text-accent-ink">
                    {/* Same words as "today": in the chair now, or next. */}
                    {now != null && it.b.startsAt <= now ? he.app.overview.now : he.app.overview.nextUp}
                  </span>
                ) : (
                  it.b.status !== 'confirmed' && <StatusBadge status={it.b.status} />
                )}
              </button>
            </li>
          ) : (
            <li key={it.x.id} className="tl-item">
              <span aria-hidden className="tl-time text-muted">
                <Ltr>{fmtTime(it.x.startsAt, tz)}</Ltr>
              </span>
              <span aria-hidden className="tl-dot" data-muted />
              <button
                type="button"
                onClick={() => onOpenBlock(it.x)}
                className="flex min-h-12 min-w-0 items-center gap-3 rounded-[1.25rem] border border-dashed border-field/50 bg-paper p-3 text-start text-muted"
              >
                <Ban className="size-4" aria-hidden />
                <Ltr className="font-bold">{`${fmtTime(it.x.startsAt, tz)}–${fmtTime(it.x.endsAt, tz)}`}</Ltr>
                <span className="truncate">{it.x.reason || he.app.blockTime}</span>
              </button>
            </li>
          );
        return i === nowIndex ? [nowLine, row] : [row];
      })}
      {now != null && nowIndex === -1 && nowLine}
    </ul>
  );
}

function MonthGrid({
  days,
  anchor,
  bookings,
  tz,
  today,
  onPick,
}: {
  days: LocalDate[];
  anchor: LocalDate;
  bookings: CalBooking[];
  tz: string;
  today: string;
  onPick: (iso: string) => void;
}) {
  const byDay = new Map<string, CalBooking[]>();
  for (const b of bookings) {
    const k = toIsoDate(getZonedParts(b.startsAt, tz));
    byDay.set(k, [...(byDay.get(k) ?? []), b]);
  }
  return (
    <section
      aria-label="תצוגת חודש"
      className="overflow-hidden rounded-[var(--radius-card)] border border-line/70 bg-white shadow-card"
    >
      <div className="grid grid-cols-7 border-b border-line">
        {he.weekdaysShort.map((w) => (
          <span key={w} className="py-2 text-center text-[13px] font-bold text-muted">
            {w}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {days.map((d) => {
          const k = toIsoDate(d);
          const list = (byDay.get(k) ?? []).filter((b) => b.status !== 'canceled');
          const other = d.month !== anchor.month;
          return (
            <button
              key={k}
              type="button"
              onClick={() => onPick(k)}
              aria-label={`${d.day}.${d.month}: ${list.length} תורים`}
              className={`flex min-h-20 flex-col items-stretch gap-1 border-s border-b border-line p-1.5 text-start transition-colors duration-[var(--duration-fast)] hover:bg-paper sm:min-h-28 ${other ? 'bg-paper/60 text-muted' : ''}`}
            >
              <span
                className={`self-start rounded-full px-2 text-[13px] font-bold ${k === today ? 'bg-accent text-on-accent' : ''}`}
              >
                {d.day}
              </span>
              <span className="hidden flex-col gap-0.5 sm:flex">
                {list.slice(0, 3).map((b) => (
                  <span key={b.id} className="truncate rounded-md bg-accent-soft px-1 text-[11px]">
                    <Ltr className="font-bold">{fmtTime(b.startsAt, tz)}</Ltr> {b.customerName}
                  </span>
                ))}
                {list.length > 3 && <span className="text-[11px] text-muted">+{list.length - 3}</span>}
              </span>
              {list.length > 0 && (
                <span className="mt-auto self-start rounded-full bg-accent px-1.5 text-[11px] font-bold text-white sm:hidden">
                  {list.length}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}
