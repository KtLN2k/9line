import { normalizeIsraeliPhone } from '@9line/shared';
import { he } from '@9line/shared/i18n';
import { ChevronDown, Search, X } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { PhoneBookingLookup } from '../components/booking/PhoneBookingLookup';
import { LegalLinks } from '../components/LegalLinks';
import {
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
  keepLinks,
  loadMyBookings,
  loadPhoneBookings,
  type MyBooking,
  type PhoneBooking,
  type PhoneBookings,
  phoneBookingAction,
} from '../lib/myBookings';
import { useTitle } from '../lib/useTitle';

const tr = he.myBookings;

type Loaded =
  | { state: 'loading' }
  | { state: 'ready'; list: MyBooking[]; phone: PhoneBookings | null }
  | { state: 'error' };

/** The list kept on this device, read fresh from each booking; `reload` after a change. */
function useMyBookings(): [Loaded, () => void] {
  const [loaded, setLoaded] = useState<Loaded>({ state: 'loading' });
  const [round, setRound] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: round asks for a fresh read
  useEffect(() => {
    let alive = true;
    Promise.all([loadMyBookings(), loadPhoneBookings().catch(() => null)]).then(
      ([list, phone]) => alive && setLoaded({ state: 'ready', list, phone }),
      () => alive && setLoaded({ state: 'error' }),
    );
    return () => {
      alive = false;
    };
  }, [round]);
  return [loaded, () => setRound((n) => n + 1)];
}

function BookingCard({ booking: b, onForget }: { booking: MyBooking | PhoneBooking; onForget: () => void }) {
  const navigate = useNavigate();
  const saved = 'token' in b ? b : null;
  const phone = 'id' in b ? b : null;
  const [openError, setOpenError] = useState<string | null>(null);
  const tz = b.timezone;
  const past = b.endsAt < Date.now();
  const day = new Intl.DateTimeFormat('he-IL', { weekday: 'short', timeZone: tz }).format(b.startsAt);
  const num = new Intl.DateTimeFormat('he-IL', { day: 'numeric', timeZone: tz }).format(b.startsAt);
  const [busy, setBusy] = useState(false);
  async function forget() {
    if (!saved) return;
    setBusy(true);
    try {
      await forgetBooking(saved.token, saved.startsAt);
      onForget();
    } catch {
      setBusy(false);
    }
  }
  async function open() {
    if (!phone) return;
    setBusy(true);
    setOpenError(null);
    try {
      const { token } = await phoneBookingAction<{ token: string }>('manage', { bookingId: phone.id });
      await navigate(`/m/${token}`);
    } catch (err) {
      setOpenError(err instanceof ApiFailure ? err.message : he.errors.INTERNAL);
    } finally {
      setBusy(false);
    }
  }

  const openClass =
    'inline-flex min-h-11 items-center gap-1 text-[15px] font-bold text-accent-ink underline-offset-4 hover:underline';
  return (
    <li className="my-card" data-past={past || saved?.status === 'canceled' || undefined}>
      <div className="flex items-start gap-4">
        <span className="my-when" aria-hidden>
          <span className="my-when-day">{day}</span>
          <span className="my-when-num">{num}</span>
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-bold text-muted">{b.businessName}</p>
          <h3 className="truncate text-[17px] leading-tight font-extrabold">{b.serviceName}</h3>
          <p className="mt-0.5 text-[14.5px]">
            {fmtLongDate(b.startsAt, tz)} · <Ltr className="font-bold">{fmtTime(b.startsAt, tz)}</Ltr>
          </p>
          {saved?.request === 'pending' && (
            <p className="mt-1.5">
              <span className="bk-pending-badge">{he.requests.statusPending}</span>
            </p>
          )}
          {saved?.request && saved.request !== 'pending' && (
            <p className="mt-1.5 text-[13.5px] font-bold text-muted">
              {saved.request === 'withdrawn' ? he.requests.withdrawnTitle : he.requests.declinedTitle}
            </p>
          )}
          {saved && !saved.request && saved.status !== 'confirmed' && (
            <p className="mt-1.5">
              <StatusBadge status={saved.status} />
            </p>
          )}
        </div>
        {saved && (
          <button
            type="button"
            onClick={() => void forget()}
            disabled={busy}
            aria-label={tr.removeLabel(b.serviceName)}
            title={tr.remove}
            className="tap -m-1 flex size-10 shrink-0 items-center justify-center rounded-full text-muted hover:bg-paper"
          >
            <X className="size-[18px]" aria-hidden />
          </button>
        )}
      </div>
      <FormError message={openError} />
      <div className="flex justify-end">
        {saved ? (
          <Link to={`/m/${saved.token}`} className={openClass}>
            {tr.open}
            <ChevronForward className="size-4" aria-hidden />
          </Link>
        ) : (
          <button type="button" className={openClass} disabled={busy} onClick={() => void open()}>
            {tr.open}
            <ChevronForward className="size-4" aria-hidden />
          </button>
        )}
      </div>
    </li>
  );
}

function Lookup({ open: initiallyOpen, onFound }: { open: boolean; onFound: () => void }) {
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
      await keepLinks(tokens);
      onFound();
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

function VerifiedPhoneBookings({ phone, onExit }: { phone: PhoneBookings; onExit: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!phone.expiresAt) return;
    const timer = window.setTimeout(onExit, Math.max(0, phone.expiresAt - Date.now()));
    return () => window.clearTimeout(timer);
  }, [phone.expiresAt, onExit]);

  async function signOut() {
    setBusy(true);
    setError(null);
    try {
      await phoneBookingAction('logout');
      onExit();
    } catch (err) {
      setError(err instanceof ApiFailure ? err.message : he.errors.INTERNAL);
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="verified-bookings-title" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-x-2">
        <h2 id="verified-bookings-title" className="text-[17px] font-bold">
          {tr.upcoming}
        </h2>
        <Button variant="ghost" loading={busy} onClick={() => void signOut()}>
          {tr.phoneAccess.logout}
        </Button>
      </div>
      <FormError message={error} />
      {phone.bookings.length > 0 ? (
        <ul className="flex flex-col gap-3">
          {phone.bookings.map((b) => (
            <BookingCard key={b.id} booking={b} onForget={onExit} />
          ))}
        </ul>
      ) : (
        <p className="rounded-[var(--radius-card)] bg-white p-5 text-muted shadow-card" role="status">
          {tr.phoneAccess.empty}
        </p>
      )}
    </section>
  );
}

export function MyBookingsPage() {
  useTitle(`${tr.title} · 9line`);
  const [loaded, reload] = useMyBookings();
  const list = loaded.state === 'ready' ? loaded.list : [];
  const phone = loaded.state === 'ready' ? loaded.phone : null;
  const now = Date.now();
  const phoneVerified = !!phone?.expiresAt && phone.expiresAt > now;
  const upcoming = list.filter((b) => b.endsAt >= now).sort((a, b) => a.startsAt - b.startsAt);
  const past = list.filter((b) => b.endsAt < now).sort((a, b) => b.startsAt - a.startsAt);
  const card = (b: MyBooking) => <BookingCard key={b.token} booking={b} onForget={reload} />;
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
        {loaded.state === 'error' && (
          <div role="alert" className="rounded-[var(--radius-card)] bg-white p-6 text-center shadow-card">
            <p className="text-[14.5px] text-muted">{tr.listUnavailable}</p>
            <Button variant="secondary" className="mt-3" onClick={() => window.location.reload()}>
              {tr.retry}
            </Button>
          </div>
        )}
        {phoneVerified && phone && <VerifiedPhoneBookings phone={phone} onExit={reload} />}
        {phone?.enabled && !phoneVerified && <PhoneBookingLookup onVerified={reload} />}
        {loaded.state === 'ready' && !phone?.enabled && list.length === 0 && (
          <div className="rounded-[var(--radius-card)] bg-white p-6 text-center shadow-card">
            <h2 className="text-[19px] font-extrabold">{tr.empty}</h2>
            <p className="mt-1.5 text-[14.5px] text-muted">{tr.emptyBody}</p>
          </div>
        )}
        {!phoneVerified && upcoming.length > 0 && (
          <section aria-labelledby="upcoming-title" className="flex flex-col gap-3">
            <h2 id="upcoming-title" className="text-[15px] font-bold text-muted">
              {tr.upcoming}
            </h2>
            <ul className="flex flex-col gap-3">{upcoming.map(card)}</ul>
          </section>
        )}
        {!phoneVerified && loaded.state !== 'loading' && (
          <Lookup open={!phone?.enabled && list.length === 0} onFound={reload} />
        )}
        {!phoneVerified && past.length > 0 && (
          <section aria-labelledby="past-title" className="flex flex-col gap-3">
            <h2 id="past-title" className="text-[15px] font-bold text-muted">
              {tr.past}
            </h2>
            <ul className="flex flex-col gap-3">{past.map(card)}</ul>
          </section>
        )}
      </main>
      <LegalLinks />
    </div>
  );
}
