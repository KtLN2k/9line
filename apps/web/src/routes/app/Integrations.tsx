import type { GoogleCalendarOption, IntegrationsStatus } from '@9line/shared';
import { AlertTriangle, Check, Copy, ExternalLink, Loader2, RefreshCw } from 'lucide-react';
import { type ReactNode, useEffect, useId, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { type SimpleIcon, siApple, siGooglecalendar, siResend } from 'simple-icons';
import { Button, Dialog, ErrorState, Skeleton } from '../../components/ui';
import { api } from '../../lib/api';
import { QUICK_GOOGLE_CONNECT } from '../../lib/calendarOffer';
import { fmtShortDate, fmtTime } from '../../lib/format';
import { isNativeApp, openExternal, SITE_ORIGIN } from '../../lib/native';
import { useToast } from '../../lib/toast';
import { useLoad } from '../../lib/useLoad';
import { useTitle } from '../../lib/useTitle';
import { bizPath, useBusiness } from './BusinessContext';
import { describeFailure, PageHeader, Toggle } from './kit';

type Tone = 'ok' | 'idle' | 'setup' | 'error' | 'busy';

const TONES: Record<Tone, string> = {
  ok: 'bg-success/10 text-success',
  idle: 'bg-paper text-muted border border-line',
  setup: 'bg-warning/10 text-warning',
  error: 'bg-danger/10 text-danger',
  busy: 'bg-paper text-ink border border-line',
};

function StateBadge({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[13px] font-bold ${TONES[tone]}`}
    >
      <span
        className={`size-2 rounded-full ${tone === 'ok' ? 'bg-success' : tone === 'error' ? 'bg-danger' : tone === 'setup' ? 'bg-warning' : 'bg-ink/30'}`}
        aria-hidden
      />
      {children}
    </span>
  );
}

/** Brand mark from simple-icons (CC0 paths; trademarks belong to their owners). */
function BrandLogo({ icon, label }: { icon: SimpleIcon; label: string }) {
  return (
    <span className="flex size-12 shrink-0 items-center justify-center rounded-[14px] border border-line bg-white">
      <svg viewBox="0 0 24 24" className="size-6" role="img" aria-label={label} fill={`#${icon.hex}`}>
        <path d={icon.path} />
      </svg>
    </span>
  );
}

function Card({
  icon,
  name,
  badge,
  children,
}: {
  icon: ReactNode;
  name: string;
  badge: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      className="rounded-[var(--radius-card)] border border-line/70 bg-white shadow-card p-4 sm:p-6"
      aria-label={name}
    >
      <div className="flex flex-wrap items-center gap-3">
        {icon}
        <h2 className="text-[18px] font-extrabold">{name}</h2>
        <span className="ms-auto">{badge}</span>
      </div>
      <div className="mt-4 flex flex-col gap-4 text-[15px]">{children}</div>
    </section>
  );
}

function when(ms: number) {
  return `${fmtShortDate(ms)} · ${fmtTime(ms)}`;
}

const RETURN_MESSAGES: Record<string, { text: string; tone: 'success' | 'error' }> = {
  choose: { text: 'החשבון חובר. נשאר לבחור לאיזה יומן לשלוח את התורים.', tone: 'success' },
  reconnected: { text: 'החשבון חובר מחדש והסנכרון ממשיך.', tone: 'success' },
  denied: { text: 'החיבור בוטל ב-Google. לא נשמר דבר.', tone: 'error' },
  scope_denied: {
    text: 'בלי הרשאה ליומן אי אפשר לסנכרן. נסו שוב וסמנו את הרשאות היומן במסך של Google.',
    tone: 'error',
  },
  expired: { text: 'עבר יותר מדי זמן. נסו לחבר שוב.', tone: 'error' },
  failed: { text: 'החיבור ל-Google לא הצליח. נסו שוב.', tone: 'error' },
  not_configured: { text: 'החיבור ליומן Google עדיין לא הוגדר במערכת.', tone: 'error' },
};

/** True once, when the owner left for Google from the dashboard calendar card for this business. */
function takeQuickConnect(businessId: string): boolean {
  try {
    const v = sessionStorage.getItem(QUICK_GOOGLE_CONNECT);
    sessionStorage.removeItem(QUICK_GOOGLE_CONNECT);
    return v === businessId;
  } catch {
    return false;
  }
}

export function IntegrationsPage() {
  const { bundle } = useBusiness();
  useTitle('חיבורים · 9line');
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const { data, error, reload } = useLoad(
    (signal) => api<IntegrationsStatus>(bizPath(bundle, '/integrations'), { signal }),
    [bundle.business.id],
  );

  const [quick, setQuick] = useState(false);
  // The dedicated calendar being created after the dashboard shortcut; 'done' waits for the reload.
  const [auto, setAuto] = useState<'idle' | 'running' | 'done'>('idle');
  // Coming back from Google's consent screen.
  useEffect(() => {
    const result = params.get('google');
    if (!result) return;
    // Started from the dashboard card: the dedicated calendar is created without another step.
    const fromCard = takeQuickConnect(bundle.business.id);
    if (result === 'choose' && fromCard) setQuick(true);
    else {
      const m = RETURN_MESSAGES[result];
      if (m) toast(m.text, m.tone);
    }
    params.delete('google');
    setParams(params, { replace: true });
  }, [params, setParams, toast, bundle.business.id]);

  useEffect(() => {
    if (!quick || !data) return;
    setQuick(false);
    const g = data.google;
    if (g.state !== 'needs_calendar' || !g.canCreate) {
      if (g.state === 'needs_calendar') toast(RETURN_MESSAGES.choose?.text ?? '', 'success');
      return;
    }
    setAuto('running');
    void api(bizPath(bundle, '/integrations/google/calendar'), {
      method: 'POST',
      json: { create: true },
    }).then(
      () => {
        toast(`היומן חובר. התורים נכנסים ליומן "${bundle.business.name} · 9line" ב-Google.`);
        setAuto('done');
        reload();
      },
      (err) => {
        toast(describeFailure(err).form, 'error');
        setAuto('idle');
        reload();
      },
    );
  }, [quick, data, bundle, toast, reload]);

  return (
    <>
      <PageHeader title="חיבורים" eyebrow="יומנים ושליחת אימיילים. 9line נשאר המקור לכל התורים." />
      {error ? (
        <ErrorState message={error.message} onRetry={reload} offline={error.code === 'OFFLINE'} />
      ) : !data ? (
        <div className="flex flex-col gap-4" aria-busy="true">
          <Skeleton className="h-48" />
          <Skeleton className="h-48" />
          <Skeleton className="h-32" />
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          <GoogleCard
            status={data.google}
            reload={reload}
            // Until the new calendar shows up in the status, a second "save" would create another one.
            creating={auto === 'running' || (auto === 'done' && data.google.state === 'needs_calendar')}
          />
          <AppleCard status={data.feed} reload={reload} />
          <EmailCard configured={data.email.configured} />
        </div>
      )}
    </>
  );
}

// ───────────── Google Calendar ─────────────

function GoogleCard({
  status: g,
  reload,
  creating = false,
}: {
  status: IntegrationsStatus['google'];
  reload: () => void;
  creating?: boolean;
}) {
  const { bundle } = useBusiness();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [confirmOff, setConfirmOff] = useState(false);

  async function run(key: string, work: () => Promise<unknown>, done?: string) {
    setBusy(key);
    try {
      await work();
      if (done) toast(done);
      reload();
    } catch (err) {
      toast(describeFailure(err).form, 'error');
    } finally {
      setBusy(null);
    }
  }
  async function connect() {
    // Google's consent screen needs the website session, which the app's browser sheet does not
    // have yet. Until the app can hand its session over, connecting is done on the website.
    if (isNativeApp()) {
      toast('את החיבור ליומן Google עושים כרגע מהאתר. פתחנו לך אותו.');
      void openExternal(`${SITE_ORIGIN}/app/integrations`);
      return;
    }
    setBusy('connect');
    try {
      const { url } = await api<{ url: string }>(bizPath(bundle, '/integrations/google/start'), {
        method: 'POST',
      });
      window.location.assign(url);
    } catch (err) {
      toast(describeFailure(err).form, 'error');
      setBusy(null);
    }
  }

  const badge =
    g.state === 'connected' ? (
      <StateBadge tone="ok">מחובר</StateBadge>
    ) : g.state === 'error' ? (
      <StateBadge tone="error">שגיאת סנכרון</StateBadge>
    ) : g.state === 'needs_calendar' || g.state === 'not_configured' ? (
      <StateBadge tone="setup">דורש הגדרה</StateBadge>
    ) : (
      <StateBadge tone="idle">לא מחובר</StateBadge>
    );

  return (
    <Card
      icon={<BrandLogo icon={siGooglecalendar} label="Google Calendar" />}
      name="יומן Google"
      badge={badge}
    >
      {g.state === 'not_configured' && (
        <p className="text-muted">
          החיבור ליומן Google עדיין לא הוגדר בשרת של 9line. כשיוגדר, אפשר יהיה לחבר כאן את היומן בלחיצה.
        </p>
      )}

      {g.state === 'disconnected' && (
        <>
          <p className="text-muted">
            כל תור חדש, שינוי מועד וביטול יופיעו אוטומטית ביומן שתבחרו. השינויים זורמים בכיוון אחד: עריכה
            ביומן Google לא משנה תורים ב-9line.
          </p>
          <p className="text-[13px] text-muted">
            נבקש מ-Google רק הרשאות ליומן: לראות את רשימת היומנים, ליצור יומן ייעודי ולכתוב בו אירועים.
            ההרשאות נפרדות מההתחברות לחשבון.
          </p>
          <div>
            <Button onClick={connect} loading={busy === 'connect'}>
              חיבור ליומן Google
            </Button>
          </div>
        </>
      )}

      {g.state !== 'disconnected' && g.state !== 'not_configured' && (
        <dl className="grid gap-x-6 gap-y-2 text-[14px] sm:grid-cols-[auto_1fr]">
          <dt className="text-muted">חשבון</dt>
          <dd className="font-medium" dir="ltr" style={{ textAlign: 'right' }}>
            {g.accountEmail ?? '—'}
          </dd>
          <dt className="text-muted">יומן</dt>
          <dd className="font-medium">{g.calendarName ?? 'עדיין לא נבחר'}</dd>
          <dt className="text-muted">סנכרון אחרון</dt>
          <dd className="font-medium">{g.lastSyncedAt ? when(g.lastSyncedAt) : 'עדיין לא בוצע'}</dd>
          {g.pending > 0 && (
            <>
              <dt className="text-muted">בתור</dt>
              <dd className="inline-flex items-center gap-1.5 font-medium">
                <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />
                {g.pending} עדכונים ממתינים
              </dd>
            </>
          )}
        </dl>
      )}

      {g.state === 'error' && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-[12px] bg-danger/5 p-3 text-[14px] text-danger"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>
            {g.error === 'reauth_required'
              ? 'Google ביטלה את ההרשאה של 9line (למשל אחרי שינוי סיסמה). צריך לחבר את החשבון מחדש; התורים יסונכרנו מיד אחר כך.'
              : g.error === 'calendar_unavailable'
                ? 'היומן שנבחר לא זמין יותר (נמחק או שההרשאה אליו הוסרה). בחרו יומן אחר.'
                : 'חלק מהתורים לא סונכרנו כי Google לא הגיבה. ננסה שוב אוטומטית; אפשר גם לנסות עכשיו.'}
          </p>
        </div>
      )}

      {creating && (
        <p role="status" className="inline-flex items-center gap-2 text-[14px] font-medium">
          <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />
          יוצרים את היומן ב-Google…
        </p>
      )}

      {!creating &&
        (g.state === 'needs_calendar' ||
          choosing ||
          (g.state === 'error' && g.error === 'calendar_unavailable')) && (
          <CalendarChooser
            status={g}
            onDone={() => {
              setChoosing(false);
              reload();
            }}
            onCancel={g.state === 'connected' ? () => setChoosing(false) : undefined}
          />
        )}

      {g.state !== 'disconnected' && g.state !== 'not_configured' && (
        <div className="flex flex-wrap gap-2">
          {g.state === 'error' && g.error === 'reauth_required' ? (
            <Button onClick={connect} loading={busy === 'connect'}>
              חיבור מחדש
            </Button>
          ) : (
            (g.state === 'connected' || (g.state === 'error' && g.error === 'sync_failed')) && (
              <Button
                variant="secondary"
                loading={busy === 'sync'}
                onClick={() =>
                  run(
                    'sync',
                    () => api(bizPath(bundle, '/integrations/google/sync'), { method: 'POST' }),
                    'הסנכרון התחיל',
                  )
                }
              >
                <RefreshCw className="size-4" aria-hidden />
                {g.state === 'error' ? 'ניסיון חוזר עכשיו' : 'סנכרון עכשיו'}
              </Button>
            )
          )}
          {g.state === 'connected' && !choosing && (
            <Button variant="ghost" onClick={() => setChoosing(true)}>
              החלפת יומן
            </Button>
          )}
          <Button
            variant="ghost"
            className="text-danger! hover:bg-danger/5"
            onClick={() => setConfirmOff(true)}
          >
            ניתוק
          </Button>
        </div>
      )}

      <Dialog
        open={confirmOff}
        onClose={() => setConfirmOff(false)}
        title="לנתק את יומן Google?"
        variant="modal"
        footer={
          <>
            <Button
              variant="danger"
              loading={busy === 'off'}
              onClick={() =>
                run(
                  'off',
                  async () => {
                    await api(bizPath(bundle, '/integrations/google'), { method: 'DELETE' });
                    setConfirmOff(false);
                  },
                  'היומן נותק',
                )
              }
            >
              ניתוק
            </Button>
            <Button variant="secondary" onClick={() => setConfirmOff(false)}>
              ביטול
            </Button>
          </>
        }
      >
        <p>
          תורים חדשים לא יגיעו יותר ליומן Google. אירועים שכבר נוצרו יישארו ביומן. ההרשאה של 9line תוסר גם
          מחשבון Google.
        </p>
      </Dialog>
    </Card>
  );
}

function CalendarChooser({
  status: g,
  onDone,
  onCancel,
}: {
  status: IntegrationsStatus['google'];
  onDone: () => void;
  onCancel?: () => void;
}) {
  const { bundle } = useBusiness();
  const toast = useToast();
  const name = useId();
  const [pick, setPick] = useState<string>(g.canCreate ? '__new' : '');
  const [saving, setSaving] = useState(false);
  const { data, error, loading } = useLoad(
    (signal) =>
      g.canChoose
        ? api<{ calendars: GoogleCalendarOption[] }>(bizPath(bundle, '/integrations/google/calendars'), {
            signal,
          })
        : Promise.resolve({ calendars: [] }),
    [bundle.business.id, g.canChoose],
  );
  async function save() {
    setSaving(true);
    try {
      await api(bizPath(bundle, '/integrations/google/calendar'), {
        method: 'POST',
        json: pick === '__new' ? { create: true } : { calendarId: pick },
      });
      toast('היומן נבחר. התורים הקרובים נשלחים אליו עכשיו.');
      onDone();
    } catch (err) {
      toast(describeFailure(err).form, 'error');
    } finally {
      setSaving(false);
    }
  }
  const option = (value: string, label: ReactNode, hint?: string) => (
    <label
      key={value}
      className="flex min-h-12 cursor-pointer items-center gap-3 rounded-[12px] border border-line px-3 py-2 transition-colors has-checked:border-ink has-checked:bg-paper has-focus-visible:ring-2 has-focus-visible:ring-ink"
    >
      <input
        type="radio"
        name={name}
        value={value}
        checked={pick === value}
        onChange={() => setPick(value)}
        className="size-4 accent-ink"
      />
      <span className="flex flex-col">
        <span className="font-bold">{label}</span>
        {hint && <span className="text-[13px] text-muted">{hint}</span>}
      </span>
    </label>
  );
  return (
    <fieldset className="flex flex-col gap-2 rounded-[14px] bg-paper/60 p-3 sm:p-4">
      <legend className="mb-2 font-bold">לאיזה יומן לשלוח את התורים?</legend>
      {g.canCreate &&
        option(
          '__new',
          `יומן חדש: ${bundle.business.name} · 9line`,
          'מומלץ: התורים נפרדים מהאירועים האישיים, ואפשר להסתיר אותם בלחיצה.',
        )}
      {loading && g.canChoose ? (
        <Skeleton className="h-12" />
      ) : error ? (
        <p className="text-[14px] text-danger">{error.message}</p>
      ) : (
        data?.calendars.map((c) => option(c.id, c.summary, c.primary ? 'היומן הראשי בחשבון' : undefined))
      )}
      <div className="mt-2 flex flex-wrap gap-2">
        <Button onClick={save} loading={saving} disabled={!pick}>
          שמירה והתחלת סנכרון
        </Button>
        {onCancel && (
          <Button variant="ghost" onClick={onCancel}>
            ביטול
          </Button>
        )}
      </div>
    </fieldset>
  );
}

// ───────────── Apple Calendar (ICS feed) ─────────────

function AppleCard({ status: f, reload }: { status: IntegrationsStatus['feed']; reload: () => void }) {
  const { bundle } = useBusiness();
  const toast = useToast();
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<'renew' | 'revoke' | null>(null);
  const [copied, setCopied] = useState(false);
  const urlId = useId();

  async function create() {
    setBusy('create');
    try {
      const res = await api<{ url: string }>(bizPath(bundle, '/integrations/feed'), { method: 'POST' });
      setUrl(res.url);
      setConfirm(null);
      reload();
    } catch (err) {
      toast(describeFailure(err).form, 'error');
    } finally {
      setBusy(null);
    }
  }
  async function revoke() {
    setBusy('revoke');
    try {
      await api(bizPath(bundle, '/integrations/feed'), { method: 'DELETE' });
      setUrl(null);
      setConfirm(null);
      toast('הקישור בוטל. יומנים שהשתמשו בו יפסיקו להתעדכן.');
      reload();
    } catch (err) {
      toast(describeFailure(err).form, 'error');
    } finally {
      setBusy(null);
    }
  }
  async function setDetails(includeDetails: boolean) {
    try {
      await api(bizPath(bundle, '/integrations/feed'), { method: 'PATCH', json: { includeDetails } });
      toast(includeDetails ? 'פרטי הלקוחות יופיעו ביומן ברענון הבא.' : 'מעכשיו היומן מציג רק את השירות.');
      reload();
    } catch (err) {
      toast(describeFailure(err).form, 'error');
    }
  }
  async function copy() {
    if (!url) return;
    await navigator.clipboard.writeText(url).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  // Active only once a calendar app actually fetched the feed.
  const badge = !f.active ? (
    <StateBadge tone="idle">לא מחובר</StateBadge>
  ) : f.lastFetchedAt ? (
    <StateBadge tone="ok">מחובר</StateBadge>
  ) : (
    <StateBadge tone="setup">ממתין להוספה ביומן</StateBadge>
  );

  return (
    <Card icon={<BrandLogo icon={siApple} label="Apple" />} name="יומן Apple" badge={badge}>
      <p className="text-muted">
        קישור מנוי פרטי שמציג את התורים ביומן של iPhone, iPad ו-Mac (וגם בכל יומן שתומך בקישורי ICS). היומן
        לקריאה בלבד, ו-Apple מרעננת אותו לפי לוח הזמנים שלה, בדרך כלל כל 15 דקות עד שעה, ולפעמים יותר.
      </p>

      {url && (
        <div className="flex flex-col gap-3 rounded-[14px] border border-ink/15 bg-paper/60 p-3 sm:p-4">
          <label htmlFor={urlId} className="font-bold">
            הקישור שלכם
          </label>
          <div className="flex flex-wrap gap-2">
            <input
              id={urlId}
              readOnly
              value={url}
              dir="ltr"
              onFocus={(e) => e.currentTarget.select()}
              className="min-h-11 min-w-0 flex-1 rounded-[var(--radius-control)] border border-line bg-white px-3 font-mono text-[13px]"
            />
            <Button variant="primary" onClick={copy}>
              {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
              {copied ? 'הועתק' : 'העתקה'}
            </Button>
            <a
              href={url.replace(/^https?:/, 'webcal:')}
              className="press inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-control)] border border-ink/15 bg-white px-4 font-bold hover:border-ink/40"
            >
              <ExternalLink className="size-4" aria-hidden />
              פתיחה ביומן
            </a>
          </div>
          <p className="text-[13px] font-bold text-warning" role="note">
            הקישור סודי ומוצג פעם אחת בלבד. כל מי שמחזיק בו רואה את התורים, אז אל תשתפו אותו. אם הוא אבד או
            דלף, צרו קישור חדש והישן יפסיק לעבוד מיד.
          </p>
          <ol className="list-decimal space-y-1 ps-5 text-[14px] text-muted">
            <li>
              ב-iPhone: הגדרות ← יומן ← חשבונות ← הוספת חשבון ← אחר ← הוספת יומן מנוי, והדביקו את הקישור.
            </li>
            <li>ב-Mac: ביומן, קובץ ← מנוי יומן חדש, והדביקו את הקישור.</li>
          </ol>
        </div>
      )}

      {f.active && (
        <div className="rounded-[14px] border border-line p-3 sm:p-4">
          <Toggle
            checked={f.includeDetails}
            onChange={(on) => void setDetails(on)}
            label="הצגת שם וטלפון הלקוח ביומן"
            hint={
              f.includeDetails
                ? 'האירועים ביומן כוללים שם, טלפון והערות. מי שמחזיק בקישור רואה אותם.'
                : 'כבוי: ביומן מופיע רק "תור" ושם השירות. הפרטים נשארים במערכת הניהול.'
            }
          />
        </div>
      )}

      {f.active && !url && (
        <dl className="grid gap-x-6 gap-y-2 text-[14px] sm:grid-cols-[auto_1fr]">
          <dt className="text-muted">הקישור נוצר</dt>
          <dd className="font-medium">{f.createdAt ? when(f.createdAt) : '—'}</dd>
          <dt className="text-muted">יומן בדק לאחרונה</dt>
          <dd className="font-medium">
            {f.lastFetchedAt ? when(f.lastFetchedAt) : 'עדיין לא. הוסיפו את הקישור ביומן.'}
          </dd>
        </dl>
      )}

      <div className="flex flex-wrap gap-2">
        {!f.active ? (
          <Button onClick={create} loading={busy === 'create'}>
            יצירת קישור ליומן
          </Button>
        ) : (
          <>
            <Button variant="secondary" onClick={() => setConfirm('renew')}>
              קישור חדש
            </Button>
            <Button
              variant="ghost"
              className="text-danger! hover:bg-danger/5"
              onClick={() => setConfirm('revoke')}
            >
              ביטול הקישור
            </Button>
          </>
        )}
      </div>

      <Dialog
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        title={confirm === 'renew' ? 'ליצור קישור חדש?' : 'לבטל את הקישור?'}
        variant="modal"
        footer={
          <>
            <Button
              variant={confirm === 'renew' ? 'primary' : 'danger'}
              loading={busy !== null}
              onClick={confirm === 'renew' ? create : revoke}
            >
              {confirm === 'renew' ? 'יצירת קישור חדש' : 'ביטול הקישור'}
            </Button>
            <Button variant="secondary" onClick={() => setConfirm(null)}>
              חזרה
            </Button>
          </>
        }
      >
        <p>
          {confirm === 'renew'
            ? 'הקישור הנוכחי יפסיק לעבוד מיד. יומנים שמשתמשים בו יפסיקו להתעדכן עד שתוסיפו את הקישור החדש.'
            : 'הקישור יפסיק לעבוד מיד, והתורים לא יתעדכנו יותר ביומנים שמשתמשים בו.'}
        </p>
      </Dialog>
    </Card>
  );
}

// ───────────── Email ─────────────

function EmailCard({ configured }: { configured: boolean }) {
  return (
    <Card
      icon={<BrandLogo icon={siResend} label="Resend" />}
      name="אימייל"
      badge={
        configured ? (
          <StateBadge tone="ok">פעיל</StateBadge>
        ) : (
          <StateBadge tone="setup">דורש הגדרה</StateBadge>
        )
      }
    >
      <p className="text-muted">
        {configured
          ? 'אישורי תור, תזכורות, שינויים וביטולים נשלחים ללקוחות באימייל, והתראה על תור חדש נשלחת אליכם.'
          : 'שליחת אימיילים עדיין לא הוגדרה בשרת של 9line. בינתיים ההתראות מופיעות בתוך המערכת בלבד, ולא נשלח דבר.'}
      </p>
      <p className="text-[14px]">
        <Link to="/app/settings" className="font-bold underline underline-offset-4">
          הגדרת התראות ותזכורות
        </Link>
      </p>
    </Card>
  );
}
