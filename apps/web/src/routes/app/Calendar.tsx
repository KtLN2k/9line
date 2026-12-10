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
import { Ban, ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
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
import { api } from '../../lib/api';
import { fmtTime, todayLocal } from '../../lib/format';
import { useToast } from '../../lib/toast';
import { useLoad } from '../../lib/useLoad';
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
  customerName: string;
  customerPhone: string | null;
}
interface CalBlock {
  id: string;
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

function useIsNarrow() {
  const [narrow, setNarrow] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches,
  );
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const on = () => setNarrow(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return narrow;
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
  const anchorIso = toIsoDate(anchor);
  const days = useMemo(() => rangeFor(view, parseIsoDate(anchorIso) as LocalDate), [view, anchorIso]);
  const from = startOfLocalDayUtc(days[0] as LocalDate, tz);
  const to = startOfLocalDayUtc(addDays(days[days.length - 1] as LocalDate, 1), tz);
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

  const bookings = (data?.bookings ?? []).filter((b) => status === 'all' || b.status === status);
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
    ...(status === 'all' ? (data?.blocks ?? []) : []).map((b) => {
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
  // Visible window: opening hours (kept to a readable 06:00–23:00 band), widened for any actual event.
  const open = hours.length ? Math.max(6 * 60, Math.min(...hours.map((h) => h.startMinute))) : 8 * 60;
  const close = hours.length ? Math.min(23 * 60, Math.max(...hours.map((h) => h.endMinute))) : 20 * 60;
  const minStart = Math.min(open, 8 * 60, ...events.map((e) => e.start));
  const maxEnd = Math.max(close, 18 * 60, ...events.map((e) => e.end));
  const startHour = Math.max(0, Math.floor(minStart / 60));
  const endHour = Math.min(24, Math.ceil(maxEnd / 60));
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
              variant="dark"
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
            className="press flex size-11 items-center justify-center rounded-full hover:bg-ink/5"
          >
            <ChevronLeft className="icon-dir size-5" aria-hidden />
          </button>
          <button
            type="button"
            aria-label={he.app.next}
            onClick={() => step(1)}
            className="press flex size-11 items-center justify-center rounded-full hover:bg-ink/5"
          >
            <ChevronRight className="icon-dir size-5" aria-hidden />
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
        <fieldset className="flex rounded-[var(--radius-control)] border border-line bg-white p-0.5">
          <legend className="sr-only">תצוגה</legend>
          {(['day', 'week', 'month'] as View[]).map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={view === v}
              onClick={() => go({ view: v })}
              className={`min-h-9 rounded-md px-3 text-[14px] font-bold transition-colors duration-[var(--duration-fast)] ${view === v ? 'bg-ink text-white' : 'text-ink/70 hover:bg-paper'}`}
            >
              {he.app[v]}
            </button>
          ))}
        </fieldset>
        <label className="sr-only" htmlFor="cal-status">
          {he.app.filters.status}
        </label>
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
          {view === 'day' && narrow ? (
            <DayAgenda
              dayKey={toIsoDate(anchor)}
              bookings={bookings}
              blocks={status === 'all' ? data.blocks : []}
              tz={tz}
              onOpen={setOpenBooking}
              onOpenBlock={setOpenBlock}
              closed={closedDay(anchor)}
            />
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
                  startHour={startHour}
                  endHour={endHour}
                  hourHeight={view === 'day' ? 64 : 52}
                  onEventClick={(e) => {
                    if (e.kind === 'block')
                      setOpenBlock(data.blocks.find((b) => `block:${b.id}` === e.id) ?? null);
                    else setOpenBooking(e.id);
                  }}
                  onSlotClick={(dayKey, minute) => setCreating({ date: dayKey, minute })}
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

function DayAgenda({
  dayKey,
  bookings,
  blocks,
  tz,
  onOpen,
  onOpenBlock,
  closed,
}: {
  dayKey: string;
  bookings: CalBooking[];
  blocks: CalBlock[];
  tz: string;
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
      <p className="rounded-[var(--radius-card)] border border-dashed border-field/50 bg-white p-8 text-center text-muted">
        {closed ? 'העסק סגור ביום הזה.' : he.app.emptyTitle}
      </p>
    );
  return (
    <ul className="flex flex-col gap-2">
      {items.map((it) =>
        it.kind === 'b' ? (
          <li key={it.b.id}>
            <button
              type="button"
              onClick={() => onOpen(it.b.id)}
              className="press flex w-full items-center gap-3 rounded-xl border border-line bg-white p-3 text-start hover:border-ink/40"
            >
              <span className="w-14 shrink-0 text-center">
                <Ltr className="block text-[16px] font-extrabold tabular-nums">
                  {fmtTime(it.b.startsAt, tz)}
                </Ltr>
                <Ltr className="block text-[12px] text-muted">{fmtTime(it.b.endsAt, tz)}</Ltr>
              </span>
              <span className="min-w-0 flex-1">
                <span
                  className={`block truncate font-bold ${it.b.status === 'canceled' ? 'text-muted line-through' : ''}`}
                >
                  {it.b.customerName}
                </span>
                <span className="block truncate text-[14px] text-muted">{it.b.serviceName}</span>
              </span>
              {it.b.status !== 'confirmed' && <StatusBadge status={it.b.status} />}
            </button>
          </li>
        ) : (
          <li key={it.x.id}>
            <button
              type="button"
              onClick={() => onOpenBlock(it.x)}
              className="flex w-full items-center gap-3 rounded-xl border border-dashed border-line bg-paper p-3 text-start text-muted"
            >
              <Ban className="size-4" aria-hidden />
              <Ltr className="font-bold">{`${fmtTime(it.x.startsAt, tz)}–${fmtTime(it.x.endsAt, tz)}`}</Ltr>
              <span className="truncate">{it.x.reason || he.app.blockTime}</span>
            </button>
          </li>
        ),
      )}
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
      className="overflow-hidden rounded-[var(--radius-card)] border border-line bg-white"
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
                className={`self-start rounded-full px-1.5 text-[13px] font-bold ${k === today ? 'bg-accent text-ink' : ''}`}
              >
                {d.day}
              </span>
              <span className="hidden flex-col gap-0.5 sm:flex">
                {list.slice(0, 3).map((b) => (
                  <span key={b.id} className="truncate rounded bg-paper px-1 text-[11px]">
                    <Ltr className="font-bold">{fmtTime(b.startsAt, tz)}</Ltr> {b.customerName}
                  </span>
                ))}
                {list.length > 3 && <span className="text-[11px] text-muted">+{list.length - 3}</span>}
              </span>
              {list.length > 0 && (
                <span className="mt-auto self-start rounded-full bg-ink px-1.5 text-[11px] font-bold text-white sm:hidden">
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
