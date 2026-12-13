import { CONTACT_TOPICS, type ContactRequest } from '@9line/shared';
import { he } from '@9line/shared/i18n';
import { type FormEvent, type ReactNode, useState } from 'react';
import { Link } from 'react-router';
import {
  Badge,
  Button,
  Dialog,
  ErrorState,
  Field,
  FormError,
  Input,
  Logo,
  Ltr,
  Skeleton,
  SkipLink,
} from '../../components/ui';
import { api } from '../../lib/api';
import { fmtShortDate, fmtTime } from '../../lib/format';
import { useToast } from '../../lib/toast';
import { useLoad } from '../../lib/useLoad';
import { useTitle } from '../../lib/useTitle';
import { describeFailure, Section, Toggle } from '../app/kit';
import { Categories, SearchSwitch, ServiceTypes, Signups, Suggestions } from './AdminDirectory';

const ta = he.admin;
const tabs = { ...ta.nav, contact: 'פניות תמיכה' };
type Tab = keyof typeof tabs;

export function AdminPage() {
  useTitle(`${ta.title} · 9line`);
  const [tab, setTab] = useState<Tab>('overview');
  return (
    <div className="min-h-dvh bg-paper">
      <SkipLink />
      <header className="border-b border-line bg-ink text-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-4 sm:px-6">
          <Link to="/" aria-label={he.a11y.homeLink}>
            <Logo tone="dark" className="h-7 w-auto" />
          </Link>
          <span className="text-[15px] font-bold">{ta.title}</span>
          <Link to="/app" className="ms-auto text-[14px] text-white/80 underline-offset-4 hover:underline">
            למערכת הניהול
          </Link>
        </div>
      </header>
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        <nav aria-label={ta.title} className="no-scrollbar relative mb-6 flex gap-1 overflow-x-auto">
          {(Object.keys(tabs) as Tab[]).map((k) => (
            <button
              key={k}
              type="button"
              aria-current={tab === k ? 'page' : undefined}
              onClick={() => setTab(k)}
              className={`min-h-10 shrink-0 rounded-lg px-3 text-[14px] font-bold ${tab === k ? 'bg-ink text-white' : 'text-ink/70 hover:bg-white'}`}
            >
              {tabs[k]}
            </button>
          ))}
        </nav>
        <main id="main">
          <h1 className="sr-only">{tabs[tab]}</h1>
          {tab === 'overview' && <Stats />}
          {tab === 'businesses' && <Businesses />}
          {tab === 'health' && <SystemHealth />}
          {tab === 'reports' && <Reports />}
          {tab === 'contact' && <ContactInbox />}
          {tab === 'signups' && <Signups />}
          {tab === 'categories' && <Categories />}
          {tab === 'serviceTypes' && <ServiceTypes />}
          {tab === 'suggestions' && <Suggestions />}
          {tab === 'search' && <SearchSwitch />}
          {tab === 'ads' && <Ads />}
          {tab === 'audit' && <Audit />}
        </main>
      </div>
    </div>
  );
}

function ContactInbox() {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const { data, error, reload } = useLoad(
    (signal) => api<{ requests: ContactRequest[] }>('/admin/contact', { signal }),
    [],
  );
  async function resolve(id: string) {
    setBusy(id);
    try {
      await api(`/admin/contact/${id}/resolve`, { method: 'POST' });
      reload();
    } catch (err) {
      toast(describeFailure(err).form, 'error');
    } finally {
      setBusy(null);
    }
  }
  if (error) return <ErrorState message={error.message} onRetry={reload} />;
  if (!data) return <Skeleton className="h-40 w-full rounded-xl" />;
  if (!data.requests.length) return <p className="text-muted">אין פניות תמיכה.</p>;
  return (
    <ul className="grid gap-3">
      {data.requests.map((request) => (
        <li key={request.id} className="min-w-0 rounded-2xl border border-line bg-white p-4 sm:p-6">
          <h2 className="text-lg font-extrabold">{CONTACT_TOPICS[request.topic]}</h2>
          <p className="mt-1 text-sm text-muted">
            {fmtShortDate(request.createdAt)} · {request.resolvedAt ? 'טופלה' : 'ממתינה לטיפול'}
          </p>
          <p className="my-4 whitespace-pre-wrap wrap-anywhere">{request.message}</p>
          <div className="flex flex-wrap items-center gap-3">
            <a
              className="font-bold text-accent-ink underline underline-offset-4"
              href={`mailto:${encodeURIComponent(request.email)}?subject=${encodeURIComponent(`פנייה ל־9line ${request.id}`)}`}
            >
              השב ל־<Ltr className="wrap-anywhere">{request.email}</Ltr>
            </a>
            {!request.resolvedAt && (
              <Button
                size="sm"
                variant="secondary"
                loading={busy === request.id}
                disabled={busy !== null}
                onClick={() => void resolve(request.id)}
              >
                סימון כטופלה
              </Button>
            )}
          </div>
          <p className="mt-2 text-xs text-muted">
            מספר פנייה: <Ltr className="wrap-anywhere">{request.id}</Ltr>
          </p>
        </li>
      ))}
    </ul>
  );
}

interface AdminStats {
  stats: Record<keyof typeof ta.stats, number>;
  cancelRate: number | null;
  analytics: {
    totals: { page_view: number; booking_started: number; booking_completed: number };
    byDevice: { mobile: { page_view: number } };
    conversion: number | null;
  };
}

const pct = (v: number | null) => (v === null ? '—' : `${Math.round(v * 1000) / 10}%`);

function Tile({
  label,
  value,
  hint,
  alert,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  alert?: boolean;
}) {
  return (
    <div
      className={`rounded-[var(--radius-card)] border bg-white p-4 ${alert ? 'border-danger/40' : 'border-line'}`}
    >
      <p className="text-[13px] text-muted">{label}</p>
      <p className={`text-[1.5rem] font-extrabold tabular-nums ${alert ? 'text-danger' : ''}`}>{value}</p>
      {hint && <p className="text-[12px] text-muted">{hint}</p>}
    </div>
  );
}

function TileGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mb-6">
      <h2 className="mb-2 text-[15px] font-extrabold">{title}</h2>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{children}</div>
    </section>
  );
}

function Stats() {
  const { data, error, reload } = useLoad((signal) => api<AdminStats>('/admin/stats', { signal }), []);
  if (error) return <ErrorState message={error.message} onRetry={reload} />;
  if (!data) return <Skeleton className="h-40 w-full rounded-xl" />;
  const s = data.stats;
  const tsx = ta.stats;
  const a = data.analytics;
  return (
    <>
      <TileGroup title={ta.statGroups.businesses}>
        <Tile label={tsx.businesses} value={s.businesses} />
        <Tile label={tsx.publishedBusinesses} value={s.publishedBusinesses} />
        <Tile label={tsx.activeBusinesses} value={s.activeBusinesses} hint={ta.activeHint} />
        <Tile label={tsx.newBusinesses} value={s.newBusinesses} />
        <Tile label={tsx.users} value={s.users} />
      </TileGroup>
      <TileGroup title={ta.statGroups.bookings}>
        <Tile label={tsx.bookingsToday} value={s.bookingsToday} />
        <Tile label={tsx.bookingsWeek} value={s.bookingsWeek} />
        <Tile label={tsx.bookingsMonth} value={s.bookingsMonth} />
        <Tile label={tsx.cancelRate} value={pct(data.cancelRate)} />
      </TileGroup>
      <TileGroup title={ta.statGroups.pages}>
        <Tile label={ta.pages.views} value={a.totals.page_view} />
        <Tile label={ta.pages.started} value={a.totals.booking_started} />
        <Tile label={ta.pages.completed} value={a.totals.booking_completed} />
        <Tile
          label={ta.pages.conversion}
          value={pct(a.conversion)}
          hint={
            a.totals.page_view
              ? `${Math.round((a.byDevice.mobile.page_view / a.totals.page_view) * 100)}% ${ta.pages.mobile}`
              : undefined
          }
        />
      </TileGroup>
      <TileGroup title={ta.statGroups.problems}>
        <Tile label={tsx.integrationErrors} value={s.integrationErrors} alert={s.integrationErrors > 0} />
        <Tile label={tsx.queueErrors} value={s.queueErrors} alert={s.queueErrors > 0} />
        <Tile label={tsx.openReports} value={s.openReports} alert={s.openReports > 0} />
      </TileGroup>
    </>
  );
}

interface Health {
  services: Record<keyof typeof ta.health.serviceNames, boolean>;
  queue: Record<string, number | null>;
  cron: { lastRunAt: number; lastOkAt: number | null; lastError: string | null; runs: number } | null;
  failing: { template: string; error: string | null; n: number }[];
}

function HealthRows({ title, rows }: { title: string; rows: [string, ReactNode, boolean?][] }) {
  return (
    <section className="rounded-[var(--radius-card)] border border-line/70 bg-white shadow-card p-4">
      <h2 className="mb-2 text-[15px] font-extrabold">{title}</h2>
      <dl className="divide-y divide-line text-[14px]">
        {rows.map(([k, v, bad]) => (
          <div key={k} className="flex items-center justify-between gap-3 py-2">
            <dt className="text-muted">{k}</dt>
            <dd className={`font-bold tabular-nums ${bad ? 'text-danger' : ''}`}>{v}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

const verifyMessages = {
  connected: 'החיבור לחשבון ולשירות Verify תקין. מסירת SMS בפועל לא נבדקה.',
  missing: 'חסרים פרטי חיבור ל־Twilio בסביבה הזו.',
  auth: 'הגישה נדחתה. בדקו את פרטי החשבון והרשאות הגישה ב־Twilio.',
  service: 'שירות Verify לא נמצא בחשבון הזה. בדקו את מזהה השירות.',
  unavailable: 'בדיקת החיבור נכשלה. נסו שוב בעוד רגע.',
};

function VerifyServiceCheck() {
  const [result, setResult] = useState<keyof typeof verifyMessages | null>(null);
  const [busy, setBusy] = useState(false);
  async function check() {
    setBusy(true);
    setResult(null);
    try {
      const { status } = await api<{ status: keyof typeof verifyMessages }>('/admin/health/verify-service', {
        method: 'POST',
      });
      setResult(status);
    } catch {
      setResult('unavailable');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mt-3">
      <Button variant="secondary" size="sm" loading={busy} onClick={() => void check()}>
        בדיקת חיבור ל־Twilio ללא שליחת SMS
      </Button>
      {result && (
        <p role="status" className="mt-2 text-[14px]">
          {verifyMessages[result]}
        </p>
      )}
    </div>
  );
}

function SystemHealth() {
  const { data, error, reload } = useLoad((signal) => api<Health>('/admin/health', { signal }), []);
  if (error) return <ErrorState message={error.message} onRetry={reload} />;
  if (!data) return <Skeleton className="h-64 w-full rounded-xl" />;
  const th = ta.health;
  const q = data.queue;
  const n = (k: string) => q[k] ?? 0;
  const now = Date.now();
  const cron = data.cron;
  const late = cron ? now - cron.lastRunAt > 30 * 60_000 : true;
  const when = (t: number) => (
    <>
      {fmtShortDate(t)} <Ltr>{fmtTime(t)}</Ltr>
    </>
  );
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <section className="rounded-[var(--radius-card)] border border-line/70 bg-white shadow-card p-4">
        <h2 className="mb-2 text-[15px] font-extrabold">{th.services}</h2>
        <ul className="divide-y divide-line text-[14px]">
          {(Object.keys(th.serviceNames) as (keyof typeof th.serviceNames)[]).map((k) => (
            <li key={k} className="flex items-center justify-between gap-3 py-2">
              <span className="text-muted">{th.serviceNames[k]}</span>
              <Badge tone={data.services[k] ? 'success' : 'neutral'}>
                {data.services[k] ? th.configured : th.notConfigured}
              </Badge>
            </li>
          ))}
        </ul>
        <VerifyServiceCheck />
      </section>
      <HealthRows
        title={th.cron}
        rows={[
          [th.cronLastRun, cron ? when(cron.lastRunAt) : th.cronNever, !cron],
          ...(cron && late ? ([[th.cronLate, '!', true]] as [string, ReactNode, boolean][]) : []),
          ...(cron?.lastError
            ? ([[th.cronError, cron.lastError, true]] as [string, ReactNode, boolean][])
            : []),
        ]}
      />
      <HealthRows
        title={th.emails}
        rows={[
          [th.sentDay, n('emailsSentDay')],
          [th.sentWeek, n('emailsSentWeek')],
          [th.failedDay, n('emailsFailedDay'), n('emailsFailedDay') > 0],
          [th.failedWeek, n('emailsFailedWeek'), n('emailsFailedWeek') > 0],
          [th.notConfiguredWeek, n('emailsNotConfiguredWeek')],
        ]}
      />
      <HealthRows
        title={th.queue}
        rows={[
          [th.due, n('outboxDue'), n('outboxDue') > 50],
          [th.scheduled, n('outboxScheduled')],
          [th.sending, n('outboxSending')],
          [th.retrying, n('outboxRetrying'), n('outboxRetrying') > 0],
          [
            th.oldestDue,
            q.oldestDueAt ? when(q.oldestDueAt) : th.none,
            Boolean(q.oldestDueAt && now - q.oldestDueAt > 30 * 60_000),
          ],
        ]}
      />
      <HealthRows
        title={th.calendar}
        rows={[
          [th.calendarActive, n('calendarActive')],
          [th.calendarReauth, n('calendarReauth'), n('calendarReauth') > 0],
          [th.calendarUnavailable, n('calendarUnavailable'), n('calendarUnavailable') > 0],
          [th.calendarRetrying, n('calendarRetrying')],
          [th.calendarFailedWeek, n('calendarFailedWeek'), n('calendarFailedWeek') > 0],
          [th.feedsActive, n('feedsActive')],
        ]}
      />
      <section className="rounded-[var(--radius-card)] border border-line/70 bg-white shadow-card p-4">
        <h2 className="mb-2 text-[15px] font-extrabold">{th.failing}</h2>
        {data.failing.length === 0 ? (
          <p className="text-[14px] text-muted">{th.noFailures}</p>
        ) : (
          <ul className="divide-y divide-line text-[14px]">
            {data.failing.map((f) => (
              <li key={`${f.template}:${f.error}`} className="flex items-center justify-between gap-3 py-2">
                <Ltr className="text-muted">
                  {f.template} · {f.error ?? '—'}
                </Ltr>
                <span className="font-bold tabular-nums">{f.n}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

interface AdminBusiness {
  id: string;
  slug: string;
  name: string;
  status: keyof typeof ta.statuses;
  isDemo: number;
  createdAt: number;
  bookings: number;
  bookingsMonth: number;
  lastActivityAt: number;
  openReports: number;
  suspendedReason: string | null;
}

function Businesses() {
  const toast = useToast();
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<keyof typeof ta.filters>('all');
  const { data, error, loading, reload } = useLoad(
    (signal) =>
      api<{ businesses: AdminBusiness[] }>(
        `/admin/businesses?q=${encodeURIComponent(query)}&status=${status}`,
        { signal },
      ),
    [query, status],
  );
  const [suspending, setSuspending] = useState<AdminBusiness | null>(null);
  const [reason, setReason] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  async function suspend(e: FormEvent) {
    e.preventDefault();
    if (!suspending) return;
    try {
      await api(`/admin/businesses/${suspending.id}/suspend`, { method: 'POST', json: { reason } });
      setSuspending(null);
      setReason('');
      reload();
    } catch (err) {
      setFormError(describeFailure(err).form);
    }
  }
  async function unsuspend(b: AdminBusiness) {
    try {
      await api(`/admin/businesses/${b.id}/unsuspend`, { method: 'POST' });
      reload();
    } catch (err) {
      toast(describeFailure(err).form, 'error');
    }
  }
  return (
    <>
      <form
        className="mb-4 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setQuery(q);
        }}
      >
        <Input
          type="search"
          aria-label={ta.search}
          placeholder={ta.search}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="max-w-sm"
        />
        <Button type="submit" variant="secondary">
          חיפוש
        </Button>
      </form>
      <fieldset className="mb-4 flex flex-wrap gap-2">
        <legend className="sr-only">{ta.filterLabel}</legend>
        {(Object.keys(ta.filters) as (keyof typeof ta.filters)[]).map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={status === k}
            onClick={() => setStatus(k)}
            className={`min-h-9 rounded-full border px-3 text-[13px] font-bold ${status === k ? 'border-ink bg-ink text-white' : 'border-line bg-white text-ink hover:border-ink/40'}`}
          >
            {ta.filters[k]}
          </button>
        ))}
      </fieldset>
      {error && <ErrorState message={error.message} onRetry={reload} />}
      {loading && !data && <Skeleton className="h-64 w-full rounded-xl" />}
      {data && (
        <div className="relative overflow-x-auto rounded-[var(--radius-card)] border border-line/70 bg-white shadow-card">
          <table className="w-full min-w-[52rem] text-[14px]">
            <thead className="bg-paper text-start text-muted">
              <tr>
                <th scope="col" className="p-3 text-start">
                  {ta.columns.business}
                </th>
                <th scope="col" className="p-3 text-start">
                  {ta.columns.status}
                </th>
                <th scope="col" className="p-3 text-start">
                  {ta.columns.bookings}
                </th>
                <th scope="col" className="p-3 text-start">
                  דיווחים
                </th>
                <th scope="col" className="p-3 text-start">
                  {ta.columns.activity}
                </th>
                <th scope="col" className="p-3 text-start">
                  {ta.columns.joined}
                </th>
                <th scope="col" className="p-3 text-start">
                  <span className="sr-only">{ta.columns.actions}</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {data.businesses.map((b) => (
                <tr key={b.id}>
                  <td className="p-3">
                    <span className="block font-bold">{b.name}</span>
                    {b.status === 'published' ? (
                      <a
                        href={`/b/${b.slug}`}
                        target="_blank"
                        rel="noopener"
                        className="text-muted underline"
                      >
                        <Ltr>/b/{b.slug}</Ltr>
                      </a>
                    ) : (
                      <Ltr className="text-muted">/b/{b.slug}</Ltr>
                    )}
                    {b.isDemo === 1 && <span className="ms-2 rounded bg-paper px-1 text-[12px]">demo</span>}
                  </td>
                  <td className="p-3">
                    {ta.statuses[b.status]}
                    {b.suspendedReason && (
                      <span className="block text-[12px] text-muted">{b.suspendedReason}</span>
                    )}
                  </td>
                  <td className="p-3 tabular-nums">
                    {b.bookingsMonth} / {b.bookings}
                  </td>
                  <td className="p-3 tabular-nums">{b.openReports}</td>
                  <td className="p-3">{fmtShortDate(b.lastActivityAt)}</td>
                  <td className="p-3">{fmtShortDate(b.createdAt)}</td>
                  <td className="p-3 text-end">
                    {b.status === 'suspended' ? (
                      <Button size="sm" variant="secondary" onClick={() => void unsuspend(b)}>
                        {ta.unsuspend}
                      </Button>
                    ) : (
                      b.status !== 'closed' && (
                        <Button size="sm" variant="danger" onClick={() => setSuspending(b)}>
                          {ta.suspend}
                        </Button>
                      )
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Dialog
        open={!!suspending}
        onClose={() => setSuspending(null)}
        title={`${ta.suspend}: ${suspending?.name ?? ''}`}
        variant="modal"
        size="sm"
        footer={
          <>
            <Button type="submit" form="suspend-form" variant="danger" disabled={reason.trim().length < 3}>
              {ta.suspend}
            </Button>
            <Button variant="ghost" onClick={() => setSuspending(null)}>
              {he.services.cancel}
            </Button>
          </>
        }
      >
        <form id="suspend-form" onSubmit={suspend} className="flex flex-col gap-3">
          <FormError message={formError} />
          <Field label={ta.suspendReason}>
            {({ id }) => (
              <Input id={id} maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} />
            )}
          </Field>
        </form>
      </Dialog>
    </>
  );
}

function Reports() {
  const toast = useToast();
  const { data, error, reload } = useLoad(
    (signal) =>
      api<{
        reports: {
          id: string;
          reason: keyof typeof ta.reasons;
          details: string | null;
          status: string;
          createdAt: number;
          businessName: string;
          slug: string;
        }[];
      }>('/admin/reports', { signal }),
    [],
  );
  async function act(id: string, status: 'resolved' | 'dismissed') {
    try {
      await api(`/admin/reports/${id}`, { method: 'POST', json: { status } });
      reload();
    } catch (err) {
      toast(describeFailure(err).form, 'error');
    }
  }
  if (error) return <ErrorState message={error.message} onRetry={reload} />;
  if (!data) return <Skeleton className="h-40 w-full rounded-xl" />;
  if (data.reports.length === 0) return <p className="text-muted">{ta.noReports}</p>;
  return (
    <ul className="divide-y divide-line rounded-[var(--radius-card)] border border-line/70 bg-white shadow-card">
      {data.reports.map((r) => (
        <li key={r.id} className="flex flex-wrap items-center gap-3 p-3">
          <div className="min-w-0 flex-1">
            <p className="font-bold">
              {r.businessName} · {ta.reasons[r.reason]}
            </p>
            {r.details && <p className="text-[14px]">{r.details}</p>}
            <p className="text-[12px] text-muted">
              {fmtShortDate(r.createdAt)} · {r.status}
            </p>
          </div>
          {r.status === 'open' && (
            <div className="flex gap-2">
              <Button size="sm" variant="primary" onClick={() => void act(r.id, 'resolved')}>
                {ta.resolve}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => void act(r.id, 'dismissed')}>
                {ta.dismiss}
              </Button>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

function Ads() {
  const toast = useToast();
  const { data, error, reload } = useLoad(
    (signal) =>
      api<{
        flags: { key: string; enabled: number }[];
        placements: { key: keyof typeof ta.placements; enabled: number }[];
        adsenseConfigured: boolean;
      }>('/admin/ads', { signal }),
    [],
  );
  async function post(path: string, enabled: boolean) {
    try {
      await api(path, { method: 'POST', json: { enabled } });
      reload();
    } catch (err) {
      toast(describeFailure(err).form, 'error');
    }
  }
  if (error) return <ErrorState message={error.message} onRetry={reload} />;
  if (!data) return <Skeleton className="h-40 w-full rounded-xl" />;
  const house = data.flags.find((f) => f.key === 'ads_house')?.enabled === 1;
  const external = data.flags.find((f) => f.key === 'ads_external_provider')?.enabled === 1;
  return (
    <div className="flex flex-col gap-6">
      <Section
        title={ta.adsHouse}
        description="מודעות פנימיות שאושרו ידנית. מוצגות רק כשגם המתג הכללי וגם המיקום פעילים. מידע אישי של לקוחות לעולם לא נשלח למפרסמים."
      >
        <div className="flex flex-col gap-3">
          <Toggle checked={house} onChange={(x) => void post('/admin/ads/house', x)} label={ta.adsHouse} />
          {data.placements.map((p) => (
            <Toggle
              key={p.key}
              checked={p.enabled === 1}
              onChange={(x) => void post(`/admin/ads/placements/${p.key}`, x)}
              label={ta.placements[p.key]}
            />
          ))}
        </div>
      </Section>
      <Section title={ta.adsExternal} description={ta.adsExternalHelp}>
        {data.adsenseConfigured || external ? (
          <Toggle
            checked={external}
            onChange={(x) => void post('/admin/ads/external', x)}
            label={ta.adsExternal}
          />
        ) : (
          <p className="text-[14px] text-muted">{ta.adsExternalOff}</p>
        )}
      </Section>
    </div>
  );
}

function Audit() {
  const { data, error, reload } = useLoad(
    (signal) =>
      api<{
        entries: {
          id: string;
          action: string;
          targetType: string | null;
          targetId: string | null;
          createdAt: number;
          actorEmail: string | null;
        }[];
      }>('/admin/audit', { signal }),
    [],
  );
  if (error) return <ErrorState message={error.message} onRetry={reload} />;
  if (!data) return <Skeleton className="h-40 w-full rounded-xl" />;
  return (
    <div className="relative overflow-x-auto rounded-[var(--radius-card)] border border-line/70 bg-white shadow-card">
      <table className="w-full min-w-[36rem] text-[13px]">
        <thead className="bg-paper text-muted">
          <tr>
            <th scope="col" className="p-2 text-start">
              מתי
            </th>
            <th scope="col" className="p-2 text-start">
              פעולה
            </th>
            <th scope="col" className="p-2 text-start">
              מבצע
            </th>
            <th scope="col" className="p-2 text-start">
              יעד
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {data.entries.map((e) => (
            <tr key={e.id}>
              <td className="p-2 whitespace-nowrap">
                {fmtShortDate(e.createdAt)} <Ltr>{fmtTime(e.createdAt)}</Ltr>
              </td>
              <td className="p-2">
                <Ltr>{e.action}</Ltr>
              </td>
              <td className="p-2">
                <Ltr>{e.actorEmail ?? '—'}</Ltr>
              </td>
              <td className="p-2">
                <Ltr>{e.targetType ? `${e.targetType}:${e.targetId?.slice(0, 8)}` : '—'}</Ltr>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
