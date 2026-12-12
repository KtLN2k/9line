import type { IntegrationsStatus } from '@9line/shared';
import { CalendarCheck, Check, Copy, X } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { siApple, siGooglecalendar } from 'simple-icons';
import { Button } from '../../components/ui';
import { api } from '../../lib/api';
import {
  CALENDAR_PROMPT_DISMISSED,
  calendarOffer,
  isAppleDevice,
  QUICK_GOOGLE_CONNECT,
} from '../../lib/calendarOffer';
import { isNativeApp, openExternal, SITE_ORIGIN } from '../../lib/native';
import { useToast } from '../../lib/toast';
import { useLoad } from '../../lib/useLoad';
import { type BusinessBundle, bizPath } from './BusinessContext';
import { describeFailure } from './kit';

const T = {
  title: 'התורים יופיעו ביומן שלכם',
  body: 'כל תור חדש, שינוי וביטול נכנסים לבד ליומן בטלפון. מחברים פעם אחת וזהו.',
  google: 'חיבור ליומן Google',
  googleFinish: 'לסיים את החיבור ל-Google',
  googleHint: (name: string) => `ניצור בחשבון שלכם יומן נפרד בשם "${name} · 9line".`,
  apple: 'הוספה ליומן iPhone',
  appleReady: 'הקישור מוכן. לחיצה אחת כדי להוסיף אותו ליומן:',
  appleOpen: 'פתיחה ביומן',
  appleCopy: 'העתקת הקישור',
  copied: 'הועתק',
  appleHint:
    'אם היומן לא נפתח: הגדרות ← יומן ← חשבונות ← הוספת חשבון ← אחר ← הוספת יומן מנוי, ומדביקים את הקישור.',
  more: 'עוד אפשרויות',
  dismiss: 'לא עכשיו',
  close: 'סגירה',
  nativeGoogle: 'את החיבור ליומן Google עושים כרגע מהאתר. פתחנו לך אותו.',
};

function Mark({ path, hex }: { path: string; hex?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="size-[18px] shrink-0"
      aria-hidden
      fill={hex ? `#${hex}` : 'currentColor'}
    >
      <path d={path} />
    </svg>
  );
}

function readDismissed(id: string): boolean {
  try {
    return localStorage.getItem(CALENDAR_PROMPT_DISMISSED(id)) === '1';
  } catch {
    return false;
  }
}

/**
 * A one-time card that offers to put the bookings in the owner's own calendar: Google in one tap
 * (the dedicated calendar is created on return), or Apple's subscription link on iPhone and Mac.
 * Shown after publishing and on the dashboard until a calendar is connected or the owner closes it.
 */
export function CalendarPrompt({ bundle }: { bundle: BusinessBundle }) {
  const id = bundle.business.id;
  const toast = useToast();
  const [hidden, setHidden] = useState(() => readDismissed(id));
  const [busy, setBusy] = useState<'google' | 'apple' | null>(null);
  const [feedUrl, setFeedUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const { data } = useLoad(
    (signal) =>
      hidden ? Promise.resolve(null) : api<IntegrationsStatus>(bizPath(bundle, '/integrations'), { signal }),
    [id, hidden],
  );
  if (hidden || !data) return null;
  const apple =
    typeof navigator !== 'undefined' && isAppleDevice(navigator.userAgent, navigator.maxTouchPoints);
  const offer = calendarOffer(data, apple);
  if (!offer.show && !feedUrl) return null;

  function dismiss() {
    setHidden(true);
    try {
      localStorage.setItem(CALENDAR_PROMPT_DISMISSED(id), '1');
    } catch {
      // Shown again next time; harmless.
    }
  }

  async function connectGoogle() {
    if (isNativeApp()) {
      toast(T.nativeGoogle);
      void openExternal(`${SITE_ORIGIN}/app/integrations`);
      return;
    }
    setBusy('google');
    try {
      const { url } = await api<{ url: string }>(bizPath(bundle, '/integrations/google/start'), {
        method: 'POST',
      });
      try {
        sessionStorage.setItem(QUICK_GOOGLE_CONNECT, id);
      } catch {
        // Without it the owner picks the calendar on the return screen, as before.
      }
      window.location.assign(url);
    } catch (err) {
      toast(describeFailure(err).form, 'error');
      setBusy(null);
    }
  }

  async function createFeed() {
    setBusy('apple');
    try {
      const res = await api<{ url: string }>(bizPath(bundle, '/integrations/feed'), { method: 'POST' });
      setFeedUrl(res.url);
    } catch (err) {
      toast(describeFailure(err).form, 'error');
    } finally {
      setBusy(null);
    }
  }

  async function copy() {
    if (!feedUrl) return;
    await navigator.clipboard.writeText(feedUrl).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  const needsCalendar = data.google.state === 'needs_calendar';
  const googleButton = offer.google ? (
    needsCalendar ? (
      <Link
        key="google"
        to="/app/integrations"
        className="press inline-flex min-h-11 items-center justify-center gap-2 rounded-[var(--radius-control)] border border-ink/15 bg-white px-4 font-bold hover:border-ink/40"
      >
        <Mark path={siGooglecalendar.path} hex={siGooglecalendar.hex} />
        {T.googleFinish}
      </Link>
    ) : (
      <Button
        key="google"
        variant={offer.first === 'google' ? 'primary' : 'secondary'}
        loading={busy === 'google'}
        onClick={() => void connectGoogle()}
      >
        <Mark
          path={siGooglecalendar.path}
          hex={offer.first === 'google' ? undefined : siGooglecalendar.hex}
        />
        {T.google}
      </Button>
    )
  ) : null;
  const appleButton = (
    <Button
      key="apple"
      variant={offer.first === 'apple' ? 'primary' : 'secondary'}
      loading={busy === 'apple'}
      onClick={() => void createFeed()}
    >
      <Mark path={siApple.path} />
      {T.apple}
    </Button>
  );

  return (
    <section
      aria-label={T.title}
      className="relative flex items-start gap-3 rounded-[var(--radius-card)] bg-white p-4 shadow-card sm:p-5"
    >
      <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-accent-soft text-accent-ink">
        <CalendarCheck className="size-5" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="font-extrabold">{T.title}</h2>
        {feedUrl ? (
          <div className="mt-1 flex flex-col gap-3">
            <p className="text-[14px] text-muted">{T.appleReady}</p>
            <div className="flex flex-wrap gap-2">
              <a
                href={feedUrl.replace(/^https?:/, 'webcal:')}
                className="press inline-flex min-h-11 items-center justify-center gap-2 rounded-[var(--radius-control)] bg-ink px-4 font-bold text-white"
              >
                <Mark path={siApple.path} />
                {T.appleOpen}
              </a>
              <Button variant="secondary" onClick={() => void copy()}>
                {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
                {copied ? T.copied : T.appleCopy}
              </Button>
            </div>
            <p className="text-[13px] text-muted">{T.appleHint}</p>
          </div>
        ) : (
          <>
            <p className="mt-0.5 text-[14px] text-muted">{T.body}</p>
            <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
              {offer.first === 'apple' ? [appleButton, googleButton] : [googleButton, appleButton]}
            </div>
            {offer.google && !needsCalendar && (
              <p className="mt-2 text-[13px] text-muted">{T.googleHint(bundle.business.name)}</p>
            )}
            <p className="mt-2 text-[13px]">
              <Link to="/app/integrations" className="font-bold underline underline-offset-4">
                {T.more}
              </Link>
            </p>
          </>
        )}
      </div>
      <button
        type="button"
        onClick={dismiss}
        aria-label={feedUrl ? T.close : T.dismiss}
        className="tap -m-1 flex size-9 items-center justify-center rounded-full text-muted hover:bg-paper"
      >
        {feedUrl ? <Check className="size-5" aria-hidden /> : <X className="size-5" aria-hidden />}
      </button>
    </section>
  );
}
