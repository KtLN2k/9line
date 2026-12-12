import { normalizeIsraeliPhone } from '@9line/shared';
import { he } from '@9line/shared/i18n';
import { Smartphone } from 'lucide-react';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { ApiFailure } from '../../lib/api';
import { fmtPhone } from '../../lib/format';
import { phoneBookingAction } from '../../lib/myBookings';
import { Button, Field, FormError, Input, Ltr } from '../ui';

const t = he.myBookings.phoneAccess;

export function PhoneBookingLookup({ onVerified }: { onVerified: () => void }) {
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState<string | null>(null);
  const [canResend, setCanResend] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const codeInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (sent) codeInput.current?.focus();
  }, [sent]);

  useEffect(() => {
    if (canResend) return;
    const timer = window.setTimeout(() => setCanResend(true), 60_000);
    return () => window.clearTimeout(timer);
  }, [canResend]);

  async function send() {
    setError(null);
    const mobile = normalizeIsraeliPhone(phone);
    if (!mobile || !/^\+9725\d{8}$/.test(mobile)) {
      setError(t.mobileInvalid);
      return;
    }
    setBusy(true);
    try {
      await phoneBookingAction('start', { phone: mobile });
      setSent(mobile);
      setCode('');
      setCanResend(false);
    } catch (err) {
      setError(err instanceof ApiFailure ? err.message : he.errors.INTERNAL);
    } finally {
      setBusy(false);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!sent) {
      await send();
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await phoneBookingAction('verify', { code });
      onVerified();
    } catch (err) {
      setError(err instanceof ApiFailure ? err.message : he.errors.INTERNAL);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-labelledby="phone-booking-title"
      className="rounded-[var(--radius-card)] bg-white p-5 shadow-card"
    >
      <h2 id="phone-booking-title" className="flex items-center gap-2 text-[19px] font-extrabold">
        <Smartphone className="size-5 shrink-0 text-accent-ink" aria-hidden />
        {t.title}
      </h2>
      <form onSubmit={(e) => void submit(e)} className="mt-3 flex flex-col gap-3" noValidate>
        {sent ? (
          <>
            <p role="status" className="text-[14px] text-muted">
              {t.sent} <Ltr>{fmtPhone(sent)}</Ltr>.
            </p>
            <Field label={t.code}>
              {({ id, describedBy }) => (
                <Input
                  ref={codeInput}
                  id={id}
                  aria-describedby={describedBy}
                  autoComplete="one-time-code"
                  inputMode="numeric"
                  dir="ltr"
                  type="text"
                  maxLength={6}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                  required
                />
              )}
            </Field>
          </>
        ) : (
          <>
            <p className="text-[14px] text-muted">{t.body}</p>
            <Field label={t.mobile} hint={t.providerNote}>
              {({ id, describedBy }) => (
                <Input
                  id={id}
                  aria-describedby={describedBy}
                  autoComplete="tel"
                  inputMode="tel"
                  type="tel"
                  dir="ltr"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  required
                />
              )}
            </Field>
          </>
        )}
        <FormError message={error} />
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" loading={busy} disabled={sent ? code.length !== 6 : !phone.trim()}>
            {sent ? t.verify : t.send}
          </Button>
          {sent && (
            <>
              <Button type="button" variant="ghost" disabled={busy || !canResend} onClick={() => void send()}>
                {t.resend}
              </Button>
              <Button
                type="button"
                variant="ghost"
                disabled={busy}
                onClick={() => {
                  setSent(null);
                  setCode('');
                  setError(null);
                }}
              >
                {t.editPhone}
              </Button>
            </>
          )}
        </div>
      </form>
    </section>
  );
}
