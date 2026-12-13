import { normalizeIsraeliPhone } from '@9line/shared';
import { he } from '@9line/shared/i18n';
import { type FormEvent, type ReactNode, useState } from 'react';
import { adsPolicyOpen } from '../lib/adsense';
import { ApiFailure } from '../lib/api';
import { sendPhoneCode, verifyPhoneCode } from '../lib/myBookings';
import { isNativeApp } from '../lib/native';
import { Button, Dialog, Field, FormError, Input } from './ui';

const tr = he.myBookings;

const failure = (err: unknown) => (err instanceof ApiFailure ? err.message : he.errors.INTERNAL);

export function PhoneField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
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

export const linkButton =
  'inline-flex min-h-11 items-center text-[14.5px] font-bold text-accent-ink underline-offset-4 hover:underline';

/**
 * Phone and a one-time code by SMS: finds every booking made with that number and keeps it on this
 * device. `onFound` gets how many were found.
 */
export function SmsLookup({ onFound }: { onFound: (found: number) => void }) {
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
      onFound(found);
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

/**
 * The way to "my bookings" from anywhere on the site: a phone number, a code by SMS, then the list.
 * The list itself needs the private /my document, so a find opens it with a full page load.
 */
export function MyBookingsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  // A fresh form each time it opens.
  const [round, setRound] = useState(0);
  return (
    <Dialog
      open={open}
      onClose={() => {
        onClose();
        setRound((n) => n + 1);
      }}
      title={tr.title}
      variant="sheet"
      size="sm"
    >
      <div className="flex flex-col gap-2">
        <SmsLookup
          key={round}
          onFound={(found) => {
            if (found > 0) window.location.assign('/my');
          }}
        />
        <div className="flex flex-wrap gap-x-4">
          <a href="/my?lookup=code" className={linkButton}>
            {tr.byCode}
          </a>
          <a href="/my" className={linkButton}>
            {tr.openList}
          </a>
        </div>
      </div>
    </Dialog>
  );
}

/** The /my page opens the phone lookup by itself when its address carries this. */
const PHONE_LOOKUP_PARAM = 'phone';

/** Whether this page was opened to show the phone lookup. */
export function wantsPhoneLookup(): boolean {
  return new URLSearchParams(window.location.search).has(PHONE_LOOKUP_PARAM);
}

/**
 * Opens the phone lookup. A document served under the ads policy may run Google's script, which must
 * never see a phone number or its code, so there the lookup opens on the private /my page instead.
 */
export function openMyBookingsLookup(show: () => void): void {
  if (adsPolicyOpen()) window.location.assign(`/my?${PHONE_LOOKUP_PARAM}=1`);
  else show();
}

/**
 * A "my bookings" button that opens the phone lookup. The app keeps no list of bookings, so it shows
 * nothing there.
 */
export function MyBookingsButton({ className, children }: { className?: string; children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  if (isNativeApp()) return null;
  return (
    <>
      <button
        type="button"
        className={className}
        aria-haspopup="dialog"
        onClick={() => openMyBookingsLookup(() => setOpen(true))}
      >
        {children ?? tr.navLink}
      </button>
      <MyBookingsDialog open={open} onClose={() => setOpen(false)} />
    </>
  );
}
