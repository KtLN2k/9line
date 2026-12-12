import { he } from '@9line/shared/i18n';
import { BellRing, Check } from 'lucide-react';
import { useEffect, useState } from 'react';
import { markReminder, reminderSet } from '../../lib/myBookings';
import { reminderAvailable, subscribeReminder, unsubscribeReminder } from '../../lib/webPush';

const tr = he.myBookings;

/**
 * "Remind me in my phone two hours before": a browser notification for this one booking, with no
 * account. Shown only where the browser can get one and the booking is more than a few minutes away.
 */
export function ReminderButton({ token, code, startsAt }: { token: string; code: string; startsAt: number }) {
  const [available, setAvailable] = useState(false);
  const [on, setOn] = useState(() => reminderSet(code));
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    void reminderAvailable().then((ok) => alive && setAvailable(ok));
    return () => {
      alive = false;
    };
  }, []);
  if (!available || startsAt < Date.now() + 10 * 60_000) return null;

  async function turnOn() {
    setBusy(true);
    setNote(null);
    try {
      const r = await subscribeReminder(token);
      if (r === 'on') {
        setOn(true);
        markReminder(code, startsAt, true);
      } else if (r === 'blocked') setNote(tr.reminderBlocked);
    } catch {
      setNote(tr.reminderFailed);
    } finally {
      setBusy(false);
    }
  }
  async function turnOff() {
    setBusy(true);
    try {
      await unsubscribeReminder(token);
      setOn(false);
      markReminder(code, startsAt, false);
    } catch {
      setNote(tr.reminderFailed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="bk-reminder" data-on={on || undefined}>
      {on ? (
        <>
          <p className="bk-reminder-on" role="status">
            <Check className="size-4" aria-hidden />
            {tr.reminderOn}
          </p>
          <button type="button" className="bk-reminder-off" disabled={busy} onClick={() => void turnOff()}>
            {tr.reminderOff}
          </button>
        </>
      ) : (
        <button type="button" className="bk-reminder-cta press" disabled={busy} onClick={() => void turnOn()}>
          <BellRing className="size-[18px]" aria-hidden />
          {tr.reminder}
        </button>
      )}
      {note && <p className="text-[13px] text-muted">{note}</p>}
    </div>
  );
}
