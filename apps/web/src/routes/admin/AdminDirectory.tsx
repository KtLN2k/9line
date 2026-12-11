import { areaLabel } from '@9line/shared';
import { he } from '@9line/shared/i18n';
import { type FormEvent, useState } from 'react';
import {
  Badge,
  Button,
  Dialog,
  ErrorState,
  Field,
  FormError,
  Input,
  Ltr,
  Select,
  Skeleton,
} from '../../components/ui';
import { api } from '../../lib/api';
import { fmtShortDate, fmtTime } from '../../lib/format';
import { useToast } from '../../lib/toast';
import { useLoad } from '../../lib/useLoad';
import { describeFailure, Section, Toggle } from '../app/kit';

const ta = he.admin;
const card = 'rounded-[var(--radius-card)] border border-line/70 bg-white shadow-card';

// ───────────── New signups ─────────────

const SIGNALS: Record<string, string> = {
  unverified_email: 'מייל לא אומת',
  disposable_email: 'מייל זמני',
  domain_burst: 'הרבה הרשמות מאותו דומיין',
  no_business: 'נרשם ולא פתח עסק',
  no_services: 'עסק בלי שירותים',
  link_in_name: 'קישור בשם העסק',
};
const PROVIDERS: Record<string, string> = { email: 'מייל וסיסמה', google: 'Google', apple: 'Apple' };

interface Signup {
  id: string;
  email: string;
  emailVerified: boolean;
  providers: string[];
  createdAt: number;
  blocked: boolean;
  isAdmin: boolean;
  businesses: {
    id: string;
    name: string;
    slug: string;
    status: string;
    services: number;
    bookings: number;
  }[];
  signals: string[];
}

export function Signups() {
  const toast = useToast();
  const [onlyFlagged, setOnlyFlagged] = useState(false);
  const { data, error, reload } = useLoad(
    (signal) => api<{ signups: Signup[] }>('/admin/signups', { signal }),
    [],
  );
  const [blocking, setBlocking] = useState<Signup | null>(null);
  const [reason, setReason] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  async function block(e: FormEvent) {
    e.preventDefault();
    if (!blocking) return;
    try {
      await api(`/admin/users/${blocking.id}/block`, { method: 'POST', json: { reason } });
      setBlocking(null);
      setReason('');
      reload();
    } catch (err) {
      setFormError(describeFailure(err).form);
    }
  }
  async function unblock(s: Signup) {
    try {
      await api(`/admin/users/${s.id}/unblock`, { method: 'POST' });
      toast('החשבון שוחרר. עסקים שהושעו איתו נשארים מושעים עד שתחזיר אותם בלשונית העסקים.');
      reload();
    } catch (err) {
      toast(describeFailure(err).form, 'error');
    }
  }

  if (error) return <ErrorState message={error.message} onRetry={reload} />;
  if (!data) return <Skeleton className="h-64 w-full rounded-xl" />;
  const rows = onlyFlagged ? data.signups.filter((s) => s.signals.length > 0) : data.signups;
  return (
    <>
      <p className="mb-3 text-[14px] text-muted">
        100 החשבונות האחרונים. המייל מוצג חלקית, ואין כאן שמות, טלפונים או פרטי לקוחות. הסימנים הם רמזים בלבד,
        לא הוכחה.
      </p>
      <div className="mb-4">
        <Toggle checked={onlyFlagged} onChange={setOnlyFlagged} label="רק חשבונות עם סימנים" />
      </div>
      {rows.length === 0 ? (
        <p className="text-muted">אין חשבונות להצגה.</p>
      ) : (
        <ul className={`divide-y divide-line ${card}`}>
          {rows.map((s) => (
            <li key={s.id} className="flex flex-wrap items-start gap-3 p-3">
              <div className="min-w-0 flex-1">
                <p className="font-bold">
                  <Ltr className="wrap-anywhere">{s.email}</Ltr>
                  {s.isAdmin && <span className="ms-2 text-[12px] text-muted">מנהל מערכת</span>}
                  {s.blocked && (
                    <span className="ms-2">
                      <Badge tone="danger">חסום</Badge>
                    </span>
                  )}
                </p>
                <p className="text-[13px] text-muted">
                  {fmtShortDate(s.createdAt)} <Ltr>{fmtTime(s.createdAt)}</Ltr> ·{' '}
                  {s.providers.map((p) => PROVIDERS[p] ?? p).join(', ') || 'ללא שיטת כניסה'}
                  {s.emailVerified ? ' · מייל אומת' : ''}
                </p>
                {s.businesses.length > 0 && (
                  <ul className="mt-1 text-[14px]">
                    {s.businesses.map((b) => (
                      <li key={b.id}>
                        {b.name} · <Ltr className="text-muted">/b/{b.slug}</Ltr> ·{' '}
                        {ta.statuses[b.status as keyof typeof ta.statuses] ?? b.status} · {b.services} שירותים
                        · {b.bookings} תורים
                      </li>
                    ))}
                  </ul>
                )}
                {s.signals.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {s.signals.map((k) => (
                      <Badge key={k} tone="accent">
                        {SIGNALS[k] ?? k}
                      </Badge>
                    ))}
                  </div>
                )}
              </div>
              {!s.isAdmin &&
                (s.blocked ? (
                  <Button size="sm" variant="secondary" onClick={() => void unblock(s)}>
                    שחרור חסימה
                  </Button>
                ) : (
                  <Button size="sm" variant="danger" onClick={() => setBlocking(s)}>
                    חסימה
                  </Button>
                ))}
            </li>
          ))}
        </ul>
      )}
      <Dialog
        open={!!blocking}
        onClose={() => setBlocking(null)}
        title={`חסימת חשבון: ${blocking?.email ?? ''}`}
        variant="modal"
        size="sm"
        footer={
          <>
            <Button type="submit" form="block-form" variant="danger" disabled={reason.trim().length < 3}>
              חסימה
            </Button>
            <Button variant="ghost" onClick={() => setBlocking(null)}>
              {he.services.cancel}
            </Button>
          </>
        }
      >
        <form id="block-form" onSubmit={block} className="flex flex-col gap-3">
          <p className="text-[14px] text-muted">
            החשבון יוצא מכל המכשירים ולא יוכל להתחבר. עסקים שרק הוא הבעלים שלהם יושעו ויורדו מהאוויר. אפשר
            לשחרר אחר כך.
          </p>
          <FormError message={formError} />
          <Field label="סיבה (נשמרת ביומן הפעולות)">
            {({ id }) => (
              <Input id={id} maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} />
            )}
          </Field>
        </form>
      </Dialog>
    </>
  );
}

// ───────────── Customer search switch ─────────────

interface SearchAdmin {
  enabled: boolean;
  listed: number;
  withArea: number;
  withServiceTypes: number;
  byArea: { area: string | null; categoryKey: string; n: number }[];
}

export function SearchSwitch() {
  const toast = useToast();
  const { data, error, reload } = useLoad((signal) => api<SearchAdmin>('/admin/search', { signal }), []);
  const cats = useLoad(
    (signal) => api<{ categories: { key: string; label: string }[] }>('/admin/categories', { signal }),
    [],
  );
  async function set(enabled: boolean) {
    try {
      await api('/admin/search', { method: 'POST', json: { enabled } });
      reload();
    } catch (err) {
      toast(describeFailure(err).form, 'error');
    }
  }
  if (error) return <ErrorState message={error.message} onRetry={reload} />;
  if (!data) return <Skeleton className="h-40 w-full rounded-xl" />;
  const catLabel = (k: string) => cats.data?.categories.find((c) => c.key === k)?.label ?? k;
  return (
    <div className="flex flex-col gap-6">
      <Section
        title="חיפוש עסקים ללקוחות"
        description="כשהחיפוש כבוי, העמוד /search מציג הודעת 'בקרוב' ולא מחזיר עסקים. כתובות העסקים (/b/...) עובדות תמיד."
      >
        <Toggle checked={data.enabled} onChange={(x) => void set(x)} label="החיפוש פעיל ללקוחות" />
        <dl className="mt-4 grid grid-cols-1 gap-2 text-[14px] sm:grid-cols-3">
          <div>
            <dt className="text-muted">עסקים שיופיעו בחיפוש</dt>
            <dd className="text-[1.25rem] font-extrabold tabular-nums">{data.listed}</dd>
          </div>
          <div>
            <dt className="text-muted">מהם עם אזור</dt>
            <dd className="text-[1.25rem] font-extrabold tabular-nums">{data.withArea}</dd>
          </div>
          <div>
            <dt className="text-muted">עסקים עם סוגי שירות</dt>
            <dd className="text-[1.25rem] font-extrabold tabular-nums">{data.withServiceTypes}</dd>
          </div>
        </dl>
        <p className="mt-3 text-[13px] text-muted">
          עסק בלי אזור יופיע רק כשהלקוח לא בוחר אזור. מקום הפרסומת בעמוד התוצאות נשלט בלשונית הפרסומות.
        </p>
      </Section>
      {data.byArea.length > 0 && (
        <Section title="פיזור לפי אזור וקטגוריה">
          <ul className="divide-y divide-line text-[14px]">
            {data.byArea.map((r) => (
              <li key={`${r.area}:${r.categoryKey}`} className="flex justify-between gap-3 py-2">
                <span>
                  {areaLabel(r.area) ?? 'בלי אזור'} · {catLabel(r.categoryKey)}
                </span>
                <span className="font-bold tabular-nums">{r.n}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
}

// ───────────── Categories ─────────────

interface AdminCategory {
  key: string;
  label: string;
  isActive: number;
  sortOrder: number;
  businesses: number;
}

export function Categories() {
  const toast = useToast();
  const { data, error, reload } = useLoad(
    (signal) => api<{ categories: AdminCategory[] }>('/admin/categories', { signal }),
    [],
  );
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState(false);
  async function save(
    c: AdminCategory,
    patch: Partial<{ label: string; isActive: boolean; sortOrder: number }>,
  ) {
    try {
      await api(`/admin/categories/${c.key}`, {
        method: 'PATCH',
        json: { label: c.label, isActive: c.isActive === 1, ...patch },
      });
      reload();
    } catch (err) {
      toast(describeFailure(err).form, 'error');
    }
  }
  async function move(i: number, dir: -1 | 1) {
    if (!data) return;
    const a = data.categories[i];
    const b = data.categories[i + dir];
    if (!a || !b) return;
    // Swap positions; equal sort orders get distinct ones.
    const ao = a.sortOrder === b.sortOrder ? b.sortOrder + dir : b.sortOrder;
    await save(a, { sortOrder: Math.max(0, ao) });
    await save(b, { sortOrder: a.sortOrder });
  }
  async function add(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api('/admin/categories', { method: 'POST', json: { label } });
      setLabel('');
      reload();
    } catch (err) {
      toast(describeFailure(err).form, 'error');
    } finally {
      setBusy(false);
    }
  }
  if (error) return <ErrorState message={error.message} onRetry={reload} />;
  if (!data) return <Skeleton className="h-40 w-full rounded-xl" />;
  return (
    <div className="flex flex-col gap-4">
      <form onSubmit={add} className="flex flex-wrap items-end gap-2">
        <Field label="קטגוריה חדשה" className="min-w-56 flex-1">
          {({ id }) => (
            <Input id={id} maxLength={40} value={label} onChange={(e) => setLabel(e.target.value)} />
          )}
        </Field>
        <Button type="submit" loading={busy} disabled={label.trim().length < 2}>
          הוספה
        </Button>
      </form>
      <p className="text-[13px] text-muted">
        קטגוריה כבויה לא מוצעת לעסקים חדשים ולא מופיעה בחיפוש. עסקים שכבר בחרו בה נשארים בה.
      </p>
      <ul className={`divide-y divide-line ${card}`}>
        {data.categories.map((c, i) => (
          <li key={c.key} className="flex flex-wrap items-center gap-3 p-3">
            <span className="min-w-0 flex-1">
              <span className="font-bold">{c.label}</span>{' '}
              <Ltr className="text-[13px] text-muted">{c.key}</Ltr>
              <span className="text-[13px] text-muted"> · {c.businesses} עסקים</span>
            </span>
            <span className="flex gap-1">
              <Button
                size="sm"
                variant="ghost"
                aria-label={`להזיז למעלה: ${c.label}`}
                disabled={i === 0}
                onClick={() => void move(i, -1)}
              >
                ↑
              </Button>
              <Button
                size="sm"
                variant="ghost"
                aria-label={`להזיז למטה: ${c.label}`}
                disabled={i === data.categories.length - 1}
                onClick={() => void move(i, 1)}
              >
                ↓
              </Button>
            </span>
            <Toggle
              checked={c.isActive === 1}
              onChange={(x) => void save(c, { isActive: x })}
              label={ta.active}
              srPrefix={c.label}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}

// ───────────── Service types ─────────────

interface AdminServiceType {
  key: string;
  categoryKey: string;
  label: string;
  isActive: number;
  sortOrder: number;
  services: number;
}

export function ServiceTypes() {
  const toast = useToast();
  const { data, error, reload } = useLoad(
    (signal) =>
      Promise.all([
        api<{ serviceTypes: AdminServiceType[] }>('/admin/service-types', { signal }),
        api<{ categories: AdminCategory[] }>('/admin/categories', { signal }),
      ]),
    [],
  );
  const [categoryKey, setCategoryKey] = useState('');
  const [label, setLabel] = useState('');
  const [editing, setEditing] = useState<AdminServiceType | null>(null);
  const [editLabel, setEditLabel] = useState('');
  async function save(t: AdminServiceType, patch: Partial<{ label: string; isActive: boolean }>) {
    try {
      await api(`/admin/service-types/${t.key}`, {
        method: 'PATCH',
        json: { label: t.label, isActive: t.isActive === 1, ...patch },
      });
      reload();
      return true;
    } catch (err) {
      toast(describeFailure(err).form, 'error');
      return false;
    }
  }
  async function add(e: FormEvent) {
    e.preventDefault();
    try {
      await api('/admin/service-types', { method: 'POST', json: { categoryKey, label } });
      setLabel('');
      reload();
    } catch (err) {
      toast(describeFailure(err).form, 'error');
    }
  }
  if (error) return <ErrorState message={error.message} onRetry={reload} />;
  if (!data) return <Skeleton className="h-40 w-full rounded-xl" />;
  const [{ serviceTypes }, { categories }] = data;
  return (
    <div className="flex flex-col gap-4">
      <form onSubmit={add} className="flex flex-wrap items-end gap-2">
        <Field label="קטגוריה">
          {({ id }) => (
            <Select id={id} value={categoryKey} onChange={(e) => setCategoryKey(e.target.value)}>
              <option value="">בחירה…</option>
              {categories.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="סוג שירות חדש" className="min-w-56 flex-1">
          {({ id }) => (
            <Input id={id} maxLength={40} value={label} onChange={(e) => setLabel(e.target.value)} />
          )}
        </Field>
        <Button type="submit" disabled={!categoryKey || label.trim().length < 2}>
          הוספה
        </Button>
      </form>
      <p className="text-[13px] text-muted">
        בעלי עסקים משייכים כל שירות לסוג מהרשימה, והלקוחות מחפשים לפי הסוגים האלה. סוג כבוי לא מוצע ולא מופיע
        בחיפוש.
      </p>
      {categories.map((c) => {
        const list = serviceTypes.filter((t) => t.categoryKey === c.key);
        if (!list.length) return null;
        return (
          <section key={c.key}>
            <h2 className="mb-2 text-[15px] font-extrabold">{c.label}</h2>
            <ul className={`divide-y divide-line ${card}`}>
              {list.map((t) => (
                <li key={t.key} className="flex flex-wrap items-center gap-3 p-3">
                  <span className="min-w-0 flex-1">
                    <span className="font-bold">{t.label}</span>
                    <span className="text-[13px] text-muted"> · {t.services} שירותים</span>
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setEditing(t);
                      setEditLabel(t.label);
                    }}
                  >
                    שינוי שם
                  </Button>
                  <Toggle
                    checked={t.isActive === 1}
                    onChange={(x) => void save(t, { isActive: x })}
                    label={ta.active}
                    srPrefix={t.label}
                  />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      <Dialog
        open={!!editing}
        onClose={() => setEditing(null)}
        title="שינוי שם סוג שירות"
        variant="modal"
        size="sm"
        footer={
          <>
            <Button type="submit" form="type-form" disabled={editLabel.trim().length < 2}>
              שמירה
            </Button>
            <Button variant="ghost" onClick={() => setEditing(null)}>
              {he.services.cancel}
            </Button>
          </>
        }
      >
        <form
          id="type-form"
          onSubmit={async (e) => {
            e.preventDefault();
            if (editing && (await save(editing, { label: editLabel }))) setEditing(null);
          }}
        >
          <Field label="שם">
            {({ id }) => (
              <Input
                id={id}
                maxLength={40}
                value={editLabel}
                onChange={(e) => setEditLabel(e.target.value)}
              />
            )}
          </Field>
        </form>
      </Dialog>
    </div>
  );
}

// ───────────── Suggestions ─────────────

interface Suggestion {
  id: string;
  kind: 'category' | 'service_type';
  categoryKey: string | null;
  categoryLabel: string | null;
  label: string;
  note: string | null;
  source: 'owner' | 'visitor';
  status: 'open' | 'accepted' | 'dismissed';
  createdAt: number;
}

const STATUS = { open: 'ממתינה', accepted: 'התקבלה', dismissed: 'נדחתה' } as const;

export function Suggestions() {
  const toast = useToast();
  const { data, error, reload } = useLoad(
    (signal) => api<{ suggestions: Suggestion[] }>('/admin/suggestions', { signal }),
    [],
  );
  const [accepting, setAccepting] = useState<Suggestion | null>(null);
  const [label, setLabel] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  async function act(
    s: Suggestion,
    json: { status: 'accepted' | 'dismissed'; create?: boolean; label?: string },
  ) {
    try {
      await api(`/admin/suggestions/${s.id}`, { method: 'POST', json });
      setAccepting(null);
      reload();
    } catch (err) {
      if (accepting) setFormError(describeFailure(err).form);
      else toast(describeFailure(err).form, 'error');
    }
  }
  if (error) return <ErrorState message={error.message} onRetry={reload} />;
  if (!data) return <Skeleton className="h-40 w-full rounded-xl" />;
  if (!data.suggestions.length)
    return (
      <p className="text-muted">אין הצעות. בעלי עסקים ומבקרים יכולים להציע קטגוריה או סוג שירות חסרים.</p>
    );
  return (
    <>
      <ul className={`divide-y divide-line ${card}`}>
        {data.suggestions.map((s) => (
          <li key={s.id} className="flex flex-wrap items-start gap-3 p-3">
            <div className="min-w-0 flex-1">
              <p className="font-bold">
                {s.kind === 'category' ? 'קטגוריה' : `סוג שירות ב${s.categoryLabel ?? 'קטגוריה'}`}: {s.label}
              </p>
              {s.note && <p className="text-[14px] whitespace-pre-wrap wrap-anywhere">{s.note}</p>}
              <p className="text-[12px] text-muted">
                {fmtShortDate(s.createdAt)} · {s.source === 'owner' ? 'בעל עסק' : 'מבקר באתר'} ·{' '}
                {STATUS[s.status]}
              </p>
            </div>
            {s.status === 'open' && (
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  onClick={() => {
                    setAccepting(s);
                    setLabel(s.label.slice(0, 40));
                    setFormError(null);
                  }}
                >
                  הוספה לרשימה
                </Button>
                <Button size="sm" variant="secondary" onClick={() => void act(s, { status: 'accepted' })}>
                  כבר קיים
                </Button>
                <Button size="sm" variant="ghost" onClick={() => void act(s, { status: 'dismissed' })}>
                  {ta.dismiss}
                </Button>
              </div>
            )}
          </li>
        ))}
      </ul>
      <Dialog
        open={!!accepting}
        onClose={() => setAccepting(null)}
        title={accepting?.kind === 'category' ? 'הוספת קטגוריה' : 'הוספת סוג שירות'}
        variant="modal"
        size="sm"
        footer={
          <>
            <Button type="submit" form="accept-form" disabled={label.trim().length < 2}>
              הוספה
            </Button>
            <Button variant="ghost" onClick={() => setAccepting(null)}>
              {he.services.cancel}
            </Button>
          </>
        }
      >
        <form
          id="accept-form"
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (accepting) void act(accepting, { status: 'accepted', create: true, label });
          }}
        >
          <p className="text-[14px] text-muted">אפשר לתקן את השם לפני שהוא נכנס לרשימה.</p>
          <FormError message={formError} />
          <Field label="שם">
            {({ id }) => (
              <Input id={id} maxLength={40} value={label} onChange={(e) => setLabel(e.target.value)} />
            )}
          </Field>
        </form>
      </Dialog>
    </>
  );
}
