import { BellRing, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { chimeEnabled, playChime, setChimeEnabled } from '../lib/chime';
import { disablePush, enablePush, type PushState, pushAvailable, pushState } from '../lib/push';
import { useToast } from '../lib/toast';
import { Section, Toggle } from '../routes/app/kit';
import { Button } from './ui';

const DISMISSED = '9line:push-prompt-dismissed';

const T = {
  title: 'התראות במכשיר הזה',
  label: 'התראה על תור חדש, ביטול או שינוי מועד',
  hint: 'נשלחת למכשיר הזה בלבד. על שינויים שעשיתם בעצמכם לא תגיע התראה.',
  blocked:
    'ההתראות חסומות בהגדרות המכשיר או הדפדפן. כדי לקבל אותן, מאפשרים התראות ל־9line בהגדרות ומרעננים את הדף.',
  sound: 'צליל כשנכנס תור והמסך פתוח',
  soundHint: 'צליל קצר ושקט, והמסך מתעדכן מעצמו.',
  install:
    'באייפון ההתראות מגיעות מ־9line שעל מסך הבית: בספארי לוחצים על כפתור השיתוף, בוחרים "הוספה למסך הבית", ופותחים את 9line משם.',
  installTitle: 'רוצים התראה על כל תור חדש?',
  failed: 'לא הצלחנו להפעיל התראות. כדאי לנסות שוב בעוד רגע.',
  failedOff: 'לא הצלחנו לכבות התראות. כדאי לנסות שוב בעוד רגע.',
  promptTitle: 'לדעת על כל תור ברגע שנקבע',
  promptBody: 'התראה במכשיר הזה על תור חדש, ביטול או שינוי מועד.',
  promptCta: 'להפעלת התראות',
  dismiss: 'לא עכשיו',
};

function usePushState() {
  const [state, setState] = useState<PushState | null>(null);
  useEffect(() => {
    if (!pushAvailable()) return;
    let alive = true;
    const read = () =>
      void pushState()
        .catch(() => 'unavailable' as const)
        .then((s) => alive && setState(s));
    read();
    // The person may change the permission in the phone's settings and come back.
    document.addEventListener('visibilitychange', read);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', read);
    };
  }, []);
  return [state, setState] as const;
}

/** The on/off switch in Settings. Available in supported browsers and installed apps. */
export function PushToggle() {
  const [state, setState] = usePushState();
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const [sound, setSound] = useState(chimeEnabled);
  if (state === null || state === 'unavailable') return null;
  if (state === 'install') return <p className="text-[14px] text-muted">{T.install}</p>;
  async function change(on: boolean) {
    setBusy(true);
    try {
      if (on) setState(await enablePush());
      else {
        await disablePush();
        setState('off');
      }
    } catch {
      toast(on ? T.failed : T.failedOff, 'error');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="flex flex-col gap-2">
      <Toggle
        checked={state === 'on'}
        onChange={(on) => void change(on)}
        disabled={busy || state === 'blocked'}
        label={T.label}
        hint={T.hint}
      />
      {state === 'blocked' && <p className="text-[14px] text-muted">{T.blocked}</p>}
      {state === 'on' && (
        <Toggle
          checked={sound}
          onChange={(on) => {
            setChimeEnabled(on);
            setSound(on);
            if (on) playChime(true);
          }}
          label={T.sound}
          hint={T.soundHint}
        />
      )}
    </div>
  );
}

/** The Settings section for notifications, shown only where this device can get them. */
export function PushSection() {
  const [state] = usePushState();
  if (state === null || state === 'unavailable') return null;
  return (
    <Section title={T.title}>
      <PushToggle />
    </Section>
  );
}

/** A one-time invitation on the dashboard, so the permission is asked for when it makes sense. */
export function PushPrompt() {
  const [state, setState] = usePushState();
  const [hidden, setHidden] = useState(() => {
    try {
      return localStorage.getItem(DISMISSED) === '1';
    } catch {
      return false;
    }
  });
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  if (hidden || (state !== 'off' && state !== 'install')) return null;
  function dismiss() {
    setHidden(true);
    try {
      localStorage.setItem(DISMISSED, '1');
    } catch {
      // Shown again next time; harmless.
    }
  }
  async function turnOn() {
    setBusy(true);
    try {
      const next = await enablePush();
      setState(next);
      if (next !== 'off') dismiss();
    } catch {
      toast(T.failed, 'error');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      aria-label={T.title}
      className="relative flex items-start gap-3 rounded-[var(--radius-card)] bg-white p-4 shadow-card sm:p-5"
    >
      <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-accent-soft text-accent-ink">
        <BellRing className="size-5" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="font-extrabold">{state === 'install' ? T.installTitle : T.promptTitle}</h2>
        <p className="mt-0.5 text-[14px] text-muted">{state === 'install' ? T.install : T.promptBody}</p>
        {state === 'off' && (
          <div className="mt-3">
            <Button variant="primary" loading={busy} onClick={() => void turnOn()}>
              {T.promptCta}
            </Button>
          </div>
        )}
      </div>
      <button
        type="button"
        onClick={dismiss}
        aria-label={T.dismiss}
        className="tap -m-1 flex size-9 items-center justify-center rounded-full text-muted hover:bg-paper"
      >
        <X className="size-5" aria-hidden />
      </button>
    </section>
  );
}

export const PUSH_SECTION_TITLE = T.title;
