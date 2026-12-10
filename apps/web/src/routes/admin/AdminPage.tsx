import { he } from '@9line/shared/i18n';
import { type FormEvent, useState } from 'react';
import { Link } from 'react-router';
import {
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

const ta = he.admin;
type Tab = keyof typeof ta.nav;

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
          {(Object.keys(ta.nav) as Tab[]).map((k) => (
            <button
              key={k}
              type="button"
              aria-current={tab === k ? 'page' : undefined}
              onClick={() => setTab(k)}
              className={`min-h-10 shrink-0 rounded-lg px-3 text-[14px] font-bold ${tab === k ? 'bg-ink text-white' : 'text-ink/70 hover:bg-white'}`}
            >
              {ta.nav[k]}
            </button>
          ))}
        </nav>
        <main id="main">
          <h1 className="sr-only">{ta.nav[tab]}</h1>
          {tab === 'overview' && <Stats />}
          {tab === 'businesses' && <Businesses />}
          {tab === 'reports' && <Reports />}
          {tab === 'categories' && <Categories />}
          {tab === 'ads' && <Ads />}
          {tab === 'audit' && <Audit />}
        </main>
      </div>
    </div>
  );
}

function Stats() {
  const { data, error, reload } = useLoad(
    (signal) => api<{ stats: Record<string, number> }>('/admin/stats', { signal }),
    [],
  );
  if (error) return <ErrorState message={error.message} onRetry={reload} />;
  if (!data) return <Skeleton className="h-40 w-full rounded-xl" />;
  const keys = Object.keys(ta.stats) as (keyof typeof ta.stats)[];
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
      {keys.map((k) => (
        <div key={k} className="rounded-[var(--radius-card)] border border-line bg-white p-4">
          <p className="text-[13px] text-muted">{ta.stats[k]}</p>
          <p className="text-[1.5rem] font-extrabold tabular-nums">{data.stats[k] ?? 0}</p>
        </div>
      ))}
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
  openReports: number;
  suspendedReason: string | null;
}

function Businesses() {
  const toast = useToast();
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const { data, error, loading, reload } = useLoad(
    (signal) =>
      api<{ businesses: AdminBusiness[] }>(`/admin/businesses?q=${encodeURIComponent(query)}`, { signal }),
    [query],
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
      {error && <ErrorState message={error.message} onRetry={reload} />}
      {loading && !data && <Skeleton className="h-64 w-full rounded-xl" />}
      {data && (
        <div className="relative overflow-x-auto rounded-[var(--radius-card)] border border-line bg-white">
          <table className="w-full min-w-[40rem] text-[14px]">
            <thead className="bg-paper text-start text-muted">
              <tr>
                <th scope="col" className="p-3 text-start">
                  עסק
                </th>
                <th scope="col" className="p-3 text-start">
                  סטטוס
                </th>
                <th scope="col" className="p-3 text-start">
                  תורים
                </th>
                <th scope="col" className="p-3 text-start">
                  דיווחים
                </th>
                <th scope="col" className="p-3 text-start">
                  נוצר
                </th>
                <th scope="col" className="p-3 text-start">
                  <span className="sr-only">פעולות</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {data.businesses.map((b) => (
                <tr key={b.id}>
                  <td className="p-3">
                    <span className="block font-bold">{b.name}</span>
                    <Ltr className="text-muted">/b/{b.slug}</Ltr>
                    {b.isDemo === 1 && <span className="ms-2 rounded bg-paper px-1 text-[12px]">demo</span>}
                  </td>
                  <td className="p-3">
                    {ta.statuses[b.status]}
                    {b.suspendedReason && (
                      <span className="block text-[12px] text-muted">{b.suspendedReason}</span>
                    )}
                  </td>
                  <td className="p-3 tabular-nums">{b.bookings}</td>
                  <td className="p-3 tabular-nums">{b.openReports}</td>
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
    <ul className="divide-y divide-line rounded-[var(--radius-card)] border border-line bg-white">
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
              <Button size="sm" variant="dark" onClick={() => void act(r.id, 'resolved')}>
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

function Categories() {
  const toast = useToast();
  const { data, error, reload } = useLoad(
    (signal) =>
      api<{ categories: { key: string; label: string; isActive: number; businesses: number }[] }>(
        '/admin/categories',
        { signal },
      ),
    [],
  );
  async function toggle(c: { key: string; label: string; isActive: number }) {
    try {
      await api(`/admin/categories/${c.key}`, {
        method: 'PATCH',
        json: { label: c.label, isActive: c.isActive !== 1 },
      });
      reload();
    } catch (err) {
      toast(describeFailure(err).form, 'error');
    }
  }
  if (error) return <ErrorState message={error.message} onRetry={reload} />;
  if (!data) return <Skeleton className="h-40 w-full rounded-xl" />;
  return (
    <ul className="divide-y divide-line rounded-[var(--radius-card)] border border-line bg-white">
      {data.categories.map((c) => (
        <li key={c.key} className="flex items-center gap-3 p-3">
          <span className="flex-1">
            <span className="font-bold">{c.label}</span> <Ltr className="text-[13px] text-muted">{c.key}</Ltr>
            <span className="text-[13px] text-muted"> · {c.businesses} עסקים</span>
          </span>
          <Toggle checked={c.isActive === 1} onChange={() => void toggle(c)} label={ta.active} />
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
      <Section title={ta.adsExternal}>
        <p className="text-[14px] text-muted">{ta.adsExternalOff}</p>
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
    <div className="relative overflow-x-auto rounded-[var(--radius-card)] border border-line bg-white">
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
