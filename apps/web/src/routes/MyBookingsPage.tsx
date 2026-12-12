import { normalizeIsraeliPhone } from '@9line/shared';
import { he } from '@9line/shared/i18n';
import { ChevronDown, Search, X } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import { Link } from 'react-router';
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
  type MyBooking,
  sendPhoneCode,
  verifyPhoneCode,
} from '../lib/myBookings';
import { useTitle } from '../lib/useTitle';

const tr = he.myBookings;

type Loaded =
  | { state: 'loading' }
  | { state: 'ready'; list: MyBooking[]; phoneLookup: boolean }
  | { state: 'error' };

/** The list kept on this device, read fresh from each booking; `reload` after a change. */
function useMyBookings(): [Loaded, () => void] {
  const [loaded, setLoaded] = useState<Loaded>({ state: 'loading' });
  const [round, setRound] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: round asks for a fresh read
  useEffect(() => {
    let alive = true;
    loadMyBookings().then(
      ({ bookings, phoneLookup }) => alive && setLoaded({ state: 'ready', list: bookings, phoneLookup }),
      () => alive && setLoaded({ state: 'error' }),
    );
    return () => {
      alive = false;
    };
  }, [round]);
  return [loaded, () => setRound((n) => n + 1)];
}

function BookingCard({ booking: b, onForget }: { booking: MyBooking; onForget: () => void }) {
  const tz = b.timezone;
  const past = b.endsAt < Date.now();
  const day = new Intl.DateTimeFormat('he-IL', { weekday: 'short', timeZone: tz }).format(b.startsAt);
  const num = new Intl.DateTimeFormat('he-IL', { day: 'numeric', timeZone: tz }).format(b.startsAt);
  const [busy, setBusy] = useState(false);
  async function forget() {
    setBusy(true);
    try {
      await forgetBooking(b.token, b.startsAt);
      onForget();
    } catch {
      setBusy(false);
    }
  }
  return (
    <li className="my-card" data-past={past || b.status === 'canceled' || undefined}>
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
          {b.request === 'pending' && (
            <p className="mt-1.5">
              <span className="bk-pending-badge">{he.requests.statusPending}</span>
            </p>
          )}
          {b.request && b.request !== 'pending' && (
            <p className="mt-1.5 text-[13.5px] font-bold text-muted">
              {b.request === 'withdrawn' ? he.requests.withdrawnTitle : he.requests.declinedTitle}
            </p>
          )}
          {!b.request && b.status !== 'confirmed' && (
            <p className="mt-1.5">
              <StatusBadge status={b.status} />
            </p>
          )}
        </div>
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
      </div>
      <div className="flex justify-end">
        <Link
          to={`/m/${b.token}`}
          className="inline-flex min-h-11 items-center gap-1 text-[15px] font-bold text-accent-ink underline-offset-4 hover:underline"
        >
          {tr.open}
          <ChevronForward className="size-4" aria-hidden />
        </Link>
      </div>
    </li>
  );
}

const failure = (err: unknown) => (err instanceof ApiFailure ? err.message : he.errors.INTERNAL);

function PhoneField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <Field label={tr.lookupPhone}>
      {({ id, describedBy }) => (
        <Input
          id={id}
          aria-describedby={describedBy}
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          dir="ltr"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          required
        />
      )}
    </Field>
  );
}

const linkButton =
  'inline-flex min-h-11 items-center text-[14.5px] font-bold text-accent-ink underline-offset-4 hover:underline';

/** Phone and the booking's confirmation code: finds that one booking. */
function CodeLookup({ onFound }: { onFound: () => void }) {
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
      setError(failure(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-3" noValidate>
      <p className="text-[14px] text-muted">{tr.lookupBody}</p>
      <PhoneField value={phone} onChange={setPhone} />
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
  );
}

/** Phone and a one-time code by SMS: finds every booking made with that number. */
function SmsLookup({ onFound }: { onFound: () => void }) {
  const [phone, setPhone] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);

  async function send(e?: FormEvent) {
    e?.preventDefault();
    setError(null);
    setResult(null);
    if (!normalizeIsraeliPhone(phone)) {
      setError(tr.lookupPhoneInvalid);
      return;
    }
    setBusy(true);
    try {
      await sendPhoneCode(phone);
      setSentTo(phone);
      setCode('');
    } catch (err) {
      setError(failure(err));
    } finally {
      setBusy(false);
    }
  }

  async function verify(e: FormEvent) {
    e.preventDefault();
    if (!sentTo) return;
    setError(null);
    setBusy(true);
    try {
      const found = await verifyPhoneCode(sentTo, code);
      onFound();
      setResult(found > 0 ? tr.smsFound(found) : tr.smsNone);
      setSentTo(null);
      setCode('');
    } catch (err) {
      setError(failure(err));
    } finally {
      setBusy(false);
    }
  }

  if (sentTo) {
    return (
      <form onSubmit={(e) => void verify(e)} className="flex flex-col gap-3" noValidate>
        <p role="status" className="rounded-lg bg-paper p-3 text-[14.5px] font-bold">
          {tr.smsSent}
        </p>
        <Field label={tr.smsCode} hint={tr.smsCodeHint}>
          {({ id, describedBy }) => (
            <Input
              id={id}
              aria-describedby={describedBy}
              dir="ltr"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={10}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
              required
            />
          )}
        </Field>
        <FormError message={error} />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <Button type="submit" variant="dark" loading={busy} disabled={code.length < 4}>
            {tr.smsVerify}
          </Button>
          <button type="button" className={linkButton} disabled={busy} onClick={() => void send()}>
            {tr.smsResend}
          </button>
          <button
            type="button"
            className={linkButton}
            disabled={busy}
            onClick={() => {
              setSentTo(null);
              setError(null);
            }}
          >
            {tr.smsOtherPhone}
          </button>
        </div>
      </form>
    );
  }
  return (
    <form onSubmit={(e) => void send(e)} className="flex flex-col gap-3" noValidate>
      <p className="text-[14px] text-muted">{tr.smsBody}</p>
      <PhoneField value={phone} onChange={setPhone} />
      <FormError message={error} />
      {result && (
        <p role="status" className="rounded-lg bg-paper p-3 text-[14.5px] font-bold">
          {result}
        </p>
      )}
      <div>
        <Button type="submit" variant="dark" loading={busy} disabled={!phone}>
          {tr.smsSend}
        </Button>
      </div>
    </form>
  );
}

function Lookup({
  open: initiallyOpen,
  phoneLookup,
  onFound,
}: {
  open: boolean;
  phoneLookup: boolean;
  onFound: () => void;
}) {
  const [open, setOpen] = useState(initiallyOpen);
  const [bySms, setBySms] = useState(phoneLookup);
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
        <div className="mt-3 flex flex-col gap-2">
          {bySms ? <SmsLookup onFound={onFound} /> : <CodeLookup onFound={onFound} />}
          {phoneLookup && (
            <div>
              <button type="button" className={linkButton} onClick={() => setBySms((v) => !v)}>
                {bySms ? tr.byCode : tr.bySms}
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

export function MyBookingsPage() {
  useTitle(`${tr.title} · 9line`);
  const [loaded, reload] = useMyBookings();
  const list = loaded.state === 'ready' ? loaded.list : [];
  const now = Date.now();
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
        {loaded.state === 'ready' && list.length === 0 && (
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
            <ul className="flex flex-col gap-3">{upcoming.map(card)}</ul>
          </section>
        )}
        {loaded.state !== 'loading' && (
          <Lookup
            open={list.length === 0}
            phoneLookup={loaded.state === 'ready' && loaded.phoneLookup}
            onFound={reload}
          />
        )}
        {past.length > 0 && (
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
