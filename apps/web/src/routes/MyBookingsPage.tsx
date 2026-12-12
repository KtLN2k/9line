import { normalizeIsraeliPhone } from '@9line/shared';
import { he } from '@9line/shared/i18n';
import { ChevronDown, Search, X } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { ReminderButton } from '../components/booking/ReminderButton';
import {
  type BookingStatus,
  Button,
  Container,
  Field,
  FormError,
  Input,
  Logo,
  Ltr,
  SkipLink,
  StatusBadge,
} from '../components/ui';
import { ChevronForward } from '../components/ui/DirIcons';
import { ApiFailure, api } from '../lib/api';
import { fmtLongDate, fmtTime } from '../lib/format';
import {
  forgetBooking,
  type SavedBooking,
  saveBooking,
  updateSaved,
  useSavedBookings,
} from '../lib/myBookings';
import { useTitle } from '../lib/useTitle';

const tr = he.myBookings;

interface Live {
  status: BookingStatus;
  /** Still a request (manual approval): waiting, or closed without becoming a booking. */
  request?: 'pending' | 'declined' | 'expired' | 'withdrawn';
  startsAt: number;
  endsAt: number;
  serviceName: string;
  code: string;
  businessName: string;
  slug: string;
  timezone: string;
}

type ManageData =
  | {
      booking: { code: string; status: BookingStatus; startsAt: number; endsAt: number; serviceName: string };
      business: { slug: string; name: string; timezone: string };
    }
  | {
      request: {
        status: NonNullable<Live['request']>;
        startsAt: number;
        endsAt: number;
        serviceName: string;
      };
      business: { slug: string; name: string; timezone: string };
    };

function liveOf(d: ManageData): Live {
  const item = 'booking' in d ? d.booking : d.request;
  return {
    status: 'booking' in d ? d.booking.status : d.request.status === 'pending' ? 'confirmed' : 'canceled',
    request: 'request' in d ? d.request.status : undefined,
    startsAt: item.startsAt,
    endsAt: item.endsAt,
    serviceName: item.serviceName,
    code: 'booking' in d ? d.booking.code : '',
    businessName: d.business.name,
    slug: d.business.slug,
    timezone: d.business.timezone,
  };
}

/** Reads each saved booking's current state, so a change made elsewhere shows here too. */
function useLive(list: SavedBooking[]) {
  const [live, setLive] = useState<Record<string, Live | 'gone' | 'error'>>({});
  const tokens = list.map((b) => b.token).join(',');
  // biome-ignore lint/correctness/useExhaustiveDependencies: keyed by the tokens on the list
  useEffect(() => {
    const ctrl = new AbortController();
    for (const b of list) {
      api<ManageData>(`/public/manage/${encodeURIComponent(b.token)}`, { signal: ctrl.signal }).then(
        (d) => {
          const v = liveOf(d);
          setLive((m) => ({ ...m, [b.token]: v }));
          if (v.startsAt !== b.startsAt || v.serviceName !== b.serviceName)
            updateSaved(b.token, { startsAt: v.startsAt, serviceName: v.serviceName });
        },
        (err) => {
          if ((err as Error).name === 'AbortError') return;
          setLive((m) => ({
            ...m,
            [b.token]: err instanceof ApiFailure && err.code === 'NOT_FOUND' ? 'gone' : 'error',
          }));
        },
      );
    }
    return () => ctrl.abort();
  }, [tokens]);
  return live;
}

function BookingCard({ saved, live }: { saved: SavedBooking; live: Live | 'gone' | 'error' | undefined }) {
  const l = typeof live === 'object' ? live : null;
  const tz = l?.timezone ?? 'Asia/Jerusalem';
  const startsAt = l?.startsAt ?? saved.startsAt;
  const past = (l?.endsAt ?? saved.startsAt) < Date.now();
  const service = l?.serviceName ?? saved.serviceName;
  const day = new Intl.DateTimeFormat('he-IL', { weekday: 'short', timeZone: tz }).format(startsAt);
  const num = new Intl.DateTimeFormat('he-IL', { day: 'numeric', timeZone: tz }).format(startsAt);
  return (
    <li className="my-card" data-past={past || l?.status === 'canceled' || undefined}>
      <div className="flex items-start gap-4">
        <span className="my-when" aria-hidden>
          <span className="my-when-day">{day}</span>
          <span className="my-when-num">{num}</span>
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-bold text-muted">{l?.businessName ?? saved.businessName}</p>
          <h3 className="truncate text-[17px] leading-tight font-extrabold">{service}</h3>
          <p className="mt-0.5 text-[14.5px]">
            {fmtLongDate(startsAt, tz)} · <Ltr className="font-bold">{fmtTime(startsAt, tz)}</Ltr>
          </p>
          {l?.request === 'pending' && (
            <p className="mt-1.5">
              <span className="bk-pending-badge">{he.requests.statusPending}</span>
            </p>
          )}
          {l?.request && l.request !== 'pending' && (
            <p className="mt-1.5 text-[13.5px] font-bold text-muted">
              {l.request === 'withdrawn' ? he.requests.withdrawnTitle : he.requests.declinedTitle}
            </p>
          )}
          {l && !l.request && l.status !== 'confirmed' && (
            <p className="mt-1.5">
              <StatusBadge status={l.status} />
            </p>
          )}
          {live === 'gone' && <p className="mt-1.5 text-[13.5px] text-muted">{tr.gone}</p>}
          {live === 'error' && <p className="mt-1.5 text-[13.5px] text-muted">{tr.unavailable}</p>}
        </div>
        <button
          type="button"
          onClick={() => forgetBooking(saved.token)}
          aria-label={tr.removeLabel(service)}
          title={tr.remove}
          className="tap -m-1 flex size-10 shrink-0 items-center justify-center rounded-full text-muted hover:bg-paper"
        >
          <X className="size-[18px]" aria-hidden />
        </button>
      </div>
      {live !== 'gone' && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {l?.status === 'confirmed' && !past ? (
            <ReminderButton token={saved.token} startsAt={startsAt} />
          ) : (
            <span />
          )}
          <Link
            to={`/m/${saved.token}`}
            className="inline-flex min-h-11 items-center gap-1 text-[15px] font-bold text-accent-ink underline-offset-4 hover:underline"
          >
            {tr.open}
            <ChevronForward className="size-4" aria-hidden />
          </Link>
        </div>
      )}
    </li>
  );
}

function Lookup({ open: initiallyOpen }: { open: boolean }) {
  const [open, setOpen] = useState(initiallyOpen);
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [found, setFound] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setFound(false);
    if (!normalizeIsraeliPhone(phone)) {
      setError(tr.lookupPhoneInvalid);
      return;
    }
    setBusy(true);
    try {
      const { tokens } = await api<{ tokens: string[] }>('/public/manage-lookup', {
        method: 'POST',
        json: { phone, code },
      });
      // Fill the entries from the booking itself, so the list shows what it is.
      await Promise.all(
        tokens.map(async (token) => {
          const v = liveOf(await api<ManageData>(`/public/manage/${encodeURIComponent(token)}`));
          saveBooking({
            token,
            slug: v.slug,
            businessName: v.businessName,
            serviceName: v.serviceName,
            startsAt: v.startsAt,
          });
        }),
      );
      setFound(true);
      setCode('');
    } catch (err) {
      setError(err instanceof ApiFailure ? err.message : he.errors.INTERNAL);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section aria-labelledby="lookup-title" className="rounded-[var(--radius-card)] bg-white p-5 shadow-card">
      <h2 id="lookup-title">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
          className="flex min-h-11 w-full items-center gap-2 text-start text-[17px] font-extrabold"
        >
          <Search className="size-5 text-accent-ink" aria-hidden />
          <span className="flex-1">{tr.lookupTitle}</span>
          <ChevronDown className={`size-5 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden />
        </button>
      </h2>
      {open && (
        <form onSubmit={(e) => void submit(e)} className="mt-3 flex flex-col gap-3" noValidate>
          <p className="text-[14px] text-muted">{tr.lookupBody}</p>
          <Field label={tr.lookupPhone}>
            {({ id, describedBy }) => (
              <Input
                id={id}
                aria-describedby={describedBy}
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                dir="ltr"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                required
              />
            )}
          </Field>
          <Field label={tr.lookupCode} hint={tr.lookupCodeHint}>
            {({ id, describedBy }) => (
              <Input
                id={id}
                aria-describedby={describedBy}
                dir="ltr"
                autoCapitalize="characters"
                autoComplete="off"
                spellCheck={false}
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                required
              />
            )}
          </Field>
          <FormError message={error} />
          {found && (
            <p role="status" className="rounded-lg bg-paper p-3 text-[14.5px] font-bold">
              {tr.lookupFound}
            </p>
          )}
          <div>
            <Button type="submit" variant="dark" loading={busy} disabled={code.length !== 6 || !phone}>
              {tr.lookupSubmit}
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}

export function MyBookingsPage() {
  useTitle(`${tr.title} · 9line`);
  const list = useSavedBookings();
  const live = useLive(list);
  const now = Date.now();
  const endOf = (b: SavedBooking) => {
    const l = live[b.token];
    return typeof l === 'object' ? l.endsAt : b.startsAt;
  };
  const upcoming = list.filter((b) => endOf(b) >= now);
  const past = list.filter((b) => endOf(b) < now).reverse();
  return (
    <div className="min-h-dvh bg-paper">
      <SkipLink />
      <header className="border-b border-line bg-white">
        <Container className="flex h-16 items-center">
          <Link to="/" aria-label={he.a11y.homeLink}>
            <Logo className="h-7 w-auto" />
          </Link>
        </Container>
      </header>
      <main id="main" className="mx-auto flex max-w-xl flex-col gap-6 px-4 py-8 sm:py-12">
        <div>
          <h1 className="text-[2rem] leading-tight font-extrabold tracking-tight">{tr.title}</h1>
          <p className="mt-1 text-[15px] text-muted">{tr.intro}</p>
        </div>
        {list.length === 0 && (
          <div className="rounded-[var(--radius-card)] bg-white p-6 text-center shadow-card">
            <h2 className="text-[19px] font-extrabold">{tr.empty}</h2>
            <p className="mt-1.5 text-[14.5px] text-muted">{tr.emptyBody}</p>
          </div>
        )}
        {upcoming.length > 0 && (
          <section aria-labelledby="upcoming-title" className="flex flex-col gap-3">
            <h2 id="upcoming-title" className="text-[15px] font-bold text-muted">
              {tr.upcoming}
            </h2>
            <ul className="flex flex-col gap-3">
              {upcoming.map((b) => (
                <BookingCard key={b.token} saved={b} live={live[b.token]} />
              ))}
            </ul>
          </section>
        )}
        <Lookup open={list.length === 0} />
        {past.length > 0 && (
          <section aria-labelledby="past-title" className="flex flex-col gap-3">
            <h2 id="past-title" className="text-[15px] font-bold text-muted">
              {tr.past}
            </h2>
            <ul className="flex flex-col gap-3">
              {past.map((b) => (
                <BookingCard key={b.token} saved={b} live={live[b.token]} />
              ))}
            </ul>
          </section>
        )}
      </main>
    </div>
  );
}
