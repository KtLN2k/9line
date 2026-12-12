import { he } from '@9line/shared/i18n';
import { ChevronDown, Plug } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { InstallApp } from '../../components/InstallApp';
import { PUSH_SECTION_TITLE, PushToggle } from '../../components/PushNotifications';
import {
  Badge,
  Button,
  buttonClass,
  Dialog,
  Field,
  FormError,
  Input,
  Select,
  Textarea,
} from '../../components/ui';
import { api } from '../../lib/api';
import { fmtWindow } from '../../lib/format';
import { pushAvailable } from '../../lib/push';
import { useSession } from '../../lib/session';
import { useToast } from '../../lib/toast';
import { useTitle } from '../../lib/useTitle';
import { bizPath, useBusiness } from './BusinessContext';
import { DetailsForm, ExceptionsEditor, HoursEditor, ServicesEditor } from './editors';
import { describeFailure, PageHeader, Section, Toggle } from './kit';
import { PageDesigner } from './PageDesigner';
import { PublishPanel, ShareLink } from './publish';

export function ServicesPage() {
  const { bundle } = useBusiness();
  useTitle(`${he.services.title} · 9line`);
  return (
    <>
      <PageHeader title={he.services.title} />
      <ServicesEditor bundle={bundle} />
    </>
  );
}

const ta = he.availability;

function PolicyForm() {
  const { bundle, reload } = useBusiness();
  const b = bundle.business;
  const toast = useToast();
  const [v, setV] = useState({
    slotIntervalMinutes: b.slotIntervalMinutes,
    minLeadMinutes: b.minLeadMinutes,
    horizonDays: b.horizonDays,
    cancelWindowMinutes: b.cancelWindowMinutes,
    cancellationPolicy: b.cancellationPolicy ?? '',
    approvalRequired: b.approvalRequired ?? false,
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFormError(null);
    try {
      await api(bizPath(bundle, '/policy'), { method: 'PATCH', json: v });
      toast(he.onboarding.saved);
      reload();
    } catch (err) {
      setFormError(describeFailure(err).form);
    } finally {
      setBusy(false);
    }
  }
  const num = (k: keyof typeof v) => (e: { target: { value: string } }) =>
    setV({ ...v, [k]: Number(e.target.value) });
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <FormError message={formError} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={ta.slotInterval}>
          {({ id }) => (
            <Select id={id} value={v.slotIntervalMinutes} onChange={num('slotIntervalMinutes')}>
              {[5, 10, 15, 20, 30, 60].map((m) => (
                <option key={m} value={m}>
                  כל {m} דק׳
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={ta.leadTime}>
          {({ id }) => (
            <Select id={id} value={v.minLeadMinutes} onChange={num('minLeadMinutes')}>
              {[0, 15, 30, 60, 120, 180, 360, 720, 1440, 2880].map((m) => (
                <option key={m} value={m}>
                  {m === 0 ? 'אין מינימום' : fmtWindow(m)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={ta.horizon}>
          {({ id }) => (
            <Select id={id} value={v.horizonDays} onChange={num('horizonDays')}>
              {[7, 14, 21, 30, 45, 60, 90, 180].map((d) => (
                <option key={d} value={d}>
                  {d} ימים קדימה
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={ta.cancelWindow} hint="עד כמה זמן לפני התור הלקוח יכול לבטל או לשנות בעצמו.">
          {({ id, describedBy }) => (
            <Select
              id={id}
              aria-describedby={describedBy}
              value={v.cancelWindowMinutes}
              onChange={num('cancelWindowMinutes')}
            >
              {[0, 60, 120, 180, 360, 720, 1440, 2880].map((m) => (
                <option key={m} value={m}>
                  {m === 0 ? 'עד מועד התור' : `${fmtWindow(m)} לפני`}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </div>
      <Toggle
        checked={v.approvalRequired}
        onChange={(on) => setV({ ...v, approvalRequired: on })}
        label={he.requests.settingLabel}
        hint={he.requests.settingHint}
      />
      <Field label="מדיניות ביטולים (טקסט ללקוחות)" optional>
        {({ id }) => (
          <Textarea
            id={id}
            rows={3}
            maxLength={400}
            value={v.cancellationPolicy}
            onChange={(e) => setV({ ...v, cancellationPolicy: e.target.value })}
          />
        )}
      </Field>
      <div>
        <Button type="submit" variant="primary" loading={busy}>
          {he.services.save}
        </Button>
      </div>
    </form>
  );
}

export function AvailabilityPage() {
  const { bundle } = useBusiness();
  useTitle(`${ta.title} · 9line`);
  return (
    <>
      <PageHeader title={ta.title} />
      <div className="flex flex-col gap-6">
        <Section title={ta.weekly}>
          <HoursEditor bundle={bundle} />
        </Section>
        <Section
          title={ta.exceptions}
          description="ימים או שעות שבהם העסק סגור. תורים קיימים לא מבוטלים אוטומטית."
        >
          <ExceptionsEditor bundle={bundle} />
        </Section>
        <Section title={ta.policy}>
          <PolicyForm />
        </Section>
      </div>
    </>
  );
}

export function PageEditorPage() {
  const { bundle, reload } = useBusiness();
  const session = useSession();
  const toast = useToast();
  const tp = he.app.pageEditor;
  useTitle(`${tp.title} · 9line`);
  const b = bundle.business;
  const [confirm, setConfirm] = useState(false);
  const [pending, setPending] = useState(false);
  const refresh = () => {
    reload();
    void session.refresh();
  };
  async function unpublish() {
    try {
      await api(bizPath(bundle, '/unpublish'), { method: 'POST' });
      toast('העמוד הוסתר');
      setConfirm(false);
      refresh();
    } catch (err) {
      toast(describeFailure(err).form, 'error');
    }
  }
  async function setBooking(enabled: boolean) {
    try {
      await api(bizPath(bundle, '/booking-enabled'), { method: 'POST', json: { enabled } });
      refresh();
    } catch (err) {
      toast(describeFailure(err).form, 'error');
    }
  }
  return (
    <>
      <PageHeader
        title={tp.title}
        eyebrow={
          <span className="inline-flex items-center gap-2">
            {tp.status}:
            <Badge
              tone={
                b.status === 'suspended'
                  ? 'danger'
                  : b.status !== 'published'
                    ? 'neutral'
                    : pending
                      ? 'accent'
                      : 'success'
              }
            >
              {b.status === 'suspended'
                ? he.admin.statuses.suspended
                : b.status !== 'published'
                  ? tp.notPublished
                  : pending
                    ? tp.pendingChanges
                    : tp.published}
            </Badge>
          </span>
        }
      />
      <div className="flex flex-col gap-6">
        <Section title={tp.link}>
          {b.status === 'published' ? (
            <div className="flex flex-col gap-5">
              <ShareLink slug={b.slug} />
              <div className="flex flex-col gap-3 border-t border-line pt-4">
                <Toggle
                  checked={b.bookingEnabled}
                  onChange={(x) => void setBooking(x)}
                  label="קביעת תורים אונליין פתוחה"
                  hint="כשכבוי, העמוד מוצג אבל אי אפשר לקבוע דרכו תור."
                />
                <div>
                  <Button variant="danger" size="sm" onClick={() => setConfirm(true)}>
                    {tp.unpublish}
                  </Button>
                </div>
              </div>
              <details className="group rounded-xl border border-line p-4">
                <summary className="tap -m-2 flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-lg p-2 font-bold">
                  שינוי כתובת העמוד
                  <ChevronDown
                    className="size-5 text-muted transition-transform group-open:rotate-180"
                    aria-hidden
                  />
                </summary>
                <p className="my-3 text-[14px] text-muted">
                  שימו לב: קישורים ישנים וקודי QR שהודפסו יפסיקו לעבוד.
                </p>
                <PublishPanel bundle={bundle} onPublished={refresh} />
              </details>
            </div>
          ) : (
            <PublishPanel bundle={bundle} onPublished={refresh} />
          )}
        </Section>
        <Section title="פרטי העסק">
          <DetailsForm bundle={bundle} onSaved={refresh} />
        </Section>
        <Section title="עיצוב העמוד">
          <PageDesigner bundle={bundle} onChanged={reload} onPendingChange={setPending} />
        </Section>
      </div>
      <Dialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title={tp.unpublish}
        variant="modal"
        size="sm"
        footer={
          <>
            <Button variant="danger" onClick={() => void unpublish()}>
              {tp.unpublish}
            </Button>
            <Button variant="ghost" onClick={() => setConfirm(false)}>
              {he.services.cancel}
            </Button>
          </>
        }
      >
        <p>{tp.unpublishConfirm}</p>
      </Dialog>
    </>
  );
}

export function SettingsPage() {
  const { bundle, reload } = useBusiness();
  const session = useSession();
  const navigate = useNavigate();
  const toast = useToast();
  const ts = he.app.settings;
  useTitle(`${ts.title} · 9line`);
  const [n, setN] = useState(bundle.notificationSettings);
  const [busy, setBusy] = useState(false);
  const [del, setDel] = useState(false);
  const [confirmEmail, setConfirmEmail] = useState('');
  const [delError, setDelError] = useState<string | null>(null);

  async function saveNotifications(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api(bizPath(bundle, '/notification-settings'), { method: 'PATCH', json: n });
      toast(he.onboarding.saved);
      reload();
    } catch (err) {
      toast(describeFailure(err).form, 'error');
    } finally {
      setBusy(false);
    }
  }
  async function deleteAccount() {
    setDelError(null);
    try {
      await api('/auth/account/delete', { method: 'POST', json: { confirmEmail } });
      await session.logout();
      navigate('/', { replace: true });
    } catch (err) {
      setDelError(describeFailure(err).form);
    }
  }
  return (
    <>
      <PageHeader title={ts.title} />
      <div className="flex flex-col gap-6">
        <Section
          title="חיבור ליומן"
          description="שליחת התורים ליומן Google או ליומן של Apple, וסטטוס שליחת האימיילים."
          actions={
            <Link to="/app/integrations" className={buttonClass('secondary', 'md')}>
              <Plug className="size-4" aria-hidden />
              לחיבורים
            </Link>
          }
        >
          <p className="text-[14px] text-muted">9line נשאר המקור לכל התורים: היומנים רק מציגים אותם.</p>
        </Section>
        {pushAvailable() && (
          <Section title={PUSH_SECTION_TITLE}>
            <PushToggle />
          </Section>
        )}
        <Section
          title="התראות"
          description={
            session.emailConfigured
              ? undefined
              : 'שליחת אימיילים עדיין לא מוגדרת בסביבה הזו — ההתראות יופיעו בתוך המערכת בלבד.'
          }
        >
          <form onSubmit={saveNotifications} className="flex flex-col gap-3">
            <Toggle
              checked={n.emailNewBooking}
              onChange={(x) => setN({ ...n, emailNewBooking: x })}
              label="אימייל על תור חדש"
            />
            <Toggle
              checked={n.emailCanceled}
              onChange={(x) => setN({ ...n, emailCanceled: x })}
              label="אימייל על ביטול"
            />
            <Toggle
              checked={n.emailRescheduled}
              onChange={(x) => setN({ ...n, emailRescheduled: x })}
              label="אימייל על שינוי מועד"
            />
            <Field label="תזכורת ללקוח באימייל" hint="נשלחת רק ללקוחות שהשאירו אימייל.">
              {({ id, describedBy }) => (
                <Select
                  id={id}
                  aria-describedby={describedBy}
                  className="sm:max-w-xs"
                  value={n.reminderHours}
                  onChange={(e) => setN({ ...n, reminderHours: Number(e.target.value) })}
                >
                  <option value={0}>ללא תזכורת</option>
                  <option value={2}>שעתיים לפני</option>
                  <option value={12}>12 שעות לפני</option>
                  <option value={24}>24 שעות לפני</option>
                </Select>
              )}
            </Field>
            <div>
              <Button type="submit" variant="primary" loading={busy}>
                {he.services.save}
              </Button>
            </div>
          </form>
        </Section>
        <Section title={ts.integrations}>
          <ul className="divide-y divide-line rounded-xl border border-line">
            <li className="flex flex-wrap items-center justify-between gap-2 p-3">
              <span className="font-bold">WhatsApp / SMS</span>
              <span className="text-[14px] text-muted">{ts.notConfigured}</span>
            </li>
          </ul>
        </Section>
        <Section title={he.pwa.installTitle}>
          <InstallApp />
        </Section>
        <Section title={ts.account}>
          <dl className="mb-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[15px]">
            <dt className="text-muted">שם</dt>
            <dd className="font-bold">{session.user?.name}</dd>
            <dt className="text-muted">אימייל</dt>
            <dd className="font-bold" dir="ltr">
              {session.user?.email}
            </dd>
            <dt className="text-muted">סטטוס</dt>
            <dd>{session.user?.emailVerified ? 'מאומת' : 'לא מאומת'}</dd>
          </dl>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              onClick={async () => {
                await session.logout();
                navigate('/', { replace: true });
              }}
            >
              התנתקות
            </Button>
            <Button variant="danger" onClick={() => setDel(true)}>
              {ts.deleteAccount}
            </Button>
          </div>
        </Section>
      </div>
      <Dialog
        open={del}
        onClose={() => setDel(false)}
        title={ts.deleteAccount}
        variant="modal"
        size="sm"
        footer={
          <>
            <Button
              variant="danger"
              disabled={confirmEmail.trim().toLowerCase() !== session.user?.email}
              onClick={() => void deleteAccount()}
            >
              {ts.deleteAccount}
            </Button>
            <Button variant="ghost" onClick={() => setDel(false)}>
              {he.services.cancel}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <p>{ts.deleteConfirm}</p>
          <FormError message={delError} />
          <Field label="אימייל">
            {({ id }) => (
              <Input
                id={id}
                type="email"
                dir="ltr"
                autoComplete="off"
                value={confirmEmail}
                onChange={(e) => setConfirmEmail(e.target.value)}
              />
            )}
          </Field>
        </div>
      </Dialog>
    </>
  );
}
