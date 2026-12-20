import { he } from '@9line/shared/i18n';
import { ImagePlus, Trash2 } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { CropDialog, IMAGE_ERRORS, readImage } from '../../components/editor/CropDialog';
import {
  Badge,
  Button,
  Dialog,
  ErrorState,
  Field,
  FormError,
  Input,
  Ltr,
  Skeleton,
} from '../../components/ui';
import { ChevronForward } from '../../components/ui/DirIcons';
import { api } from '../../lib/api';
import { fmtLongDate, fmtTime } from '../../lib/format';
import { apiBase } from '../../lib/native';
import { useToast } from '../../lib/toast';
import { useLoad } from '../../lib/useLoad';
import { useIsNarrow } from '../../lib/useNarrow';
import { useTitle } from '../../lib/useTitle';
import { type BusinessBundle, bizPath, useBusiness } from './BusinessContext';
import { type HourRow, HoursEditor, type OwnerService } from './editors';
import { describeFailure, PageHeader, Section, Toggle } from './kit';

const tt = he.app.team;

interface StaffDetail {
  staff: {
    id: string;
    displayName: string;
    title: string | null;
    isActive: boolean;
    photoVersion: number | null;
  };
  hours: HourRow[] | null;
  serviceIds: string[];
  timeOff: { id: string; startsAt: number; endsAt: number; note: string | null }[];
}

export function staffPhotoUrl(id: string, version: number | null | undefined): string | null {
  return version ? `${apiBase()}/api/v1/staff-photo/${encodeURIComponent(id)}?v=${version}` : null;
}

function Avatar({ name, photo, size = 'md' }: { name: string; photo: string | null; size?: 'md' | 'lg' }) {
  const cls = size === 'lg' ? 'size-20 text-[28px]' : 'size-11 text-[17px]';
  return photo ? (
    <img src={photo} alt="" className={`${cls} shrink-0 rounded-full object-cover`} />
  ) : (
    <span
      aria-hidden
      className={`${cls} flex shrink-0 items-center justify-center rounded-full bg-paper font-extrabold`}
    >
      {name.slice(0, 1)}
    </span>
  );
}

export function TeamPage() {
  const { bundle, reload } = useBusiness();
  useTitle(`${he.app.nav.team} · 9line`);
  return (
    <>
      <PageHeader title={he.app.nav.team} />
      <TeamEditor bundle={bundle} reload={reload} />
    </>
  );
}

export function TeamEditor({ bundle, reload }: { bundle: BusinessBundle; reload: () => void }) {
  const toast = useToast();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  async function add(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    try {
      const { id } = await api<{ id: string }>(bizPath(bundle, '/staff'), {
        method: 'POST',
        json: { displayName: name, isActive: true },
      });
      setName('');
      toast(he.onboarding.saved);
      reload();
      setOpen(id);
    } catch (err) {
      toast(describeFailure(err).form, 'error');
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Section title={tt.title} description={tt.intro}>
        <ul className="mb-4 divide-y divide-line overflow-hidden rounded-xl border border-line">
          {bundle.staff.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                onClick={() => setOpen(s.id)}
                className="tap flex min-h-16 w-full items-center gap-3 p-3 text-start hover:bg-paper"
              >
                <Avatar name={s.displayName} photo={staffPhotoUrl(s.id, s.photoVersion)} />
                <span className={`min-w-0 flex-1 truncate font-bold ${s.isActive ? '' : 'text-muted'}`}>
                  {s.displayName}
                </span>
                {!s.isActive && <Badge>{tt.inactive}</Badge>}
                <ChevronForward className="size-5 shrink-0 text-muted" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
        <form onSubmit={add} className="flex flex-wrap items-end gap-2">
          <Field label={tt.newName} className="min-w-0 flex-1">
            {({ id }) => (
              <Input id={id} maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
            )}
          </Field>
          <Button type="submit" variant="secondary" loading={busy} disabled={!name.trim()}>
            {tt.add}
          </Button>
        </form>
      </Section>
      {open && (
        <StaffDialog bundle={bundle} staffId={open} onClose={() => setOpen(null)} onChanged={reload} />
      )}
    </>
  );
}

function StaffDialog({
  bundle,
  staffId,
  onClose,
  onChanged,
}: {
  bundle: BusinessBundle;
  staffId: string;
  onClose: () => void;
  onChanged: () => void;
}) {
  const narrow = useIsNarrow();
  const path = (p = '') => bizPath(bundle, `/staff/${staffId}${p}`);
  const { data, error, loading, reload } = useLoad(
    (signal) => api<StaffDetail>(path(), { signal }),
    [staffId],
  );
  const changed = () => {
    reload();
    onChanged();
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={data?.staff.displayName ?? tt.title}
      variant={narrow ? 'sheet' : 'drawer'}
    >
      {loading && !data && <Skeleton className="h-64 w-full rounded-xl" />}
      {error && <ErrorState message={error.message} onRetry={reload} />}
      {data && (
        <div className="flex flex-col gap-7">
          <ProfileBlock bundle={bundle} detail={data} path={path} onChanged={changed} />
          <ServicesBlock bundle={bundle} detail={data} path={path} onChanged={changed} />
          <HoursBlock bundle={bundle} detail={data} path={path} onChanged={changed} />
          <TimeOffBlock bundle={bundle} detail={data} path={path} onChanged={changed} />
        </div>
      )}
    </Dialog>
  );
}

interface BlockProps {
  bundle: BusinessBundle;
  detail: StaffDetail;
  path: (p?: string) => string;
  onChanged: () => void;
}

function BlockTitle({ children, hint }: { children: string; hint?: string }) {
  return (
    <div className="mb-3">
      <h3 className="text-[16px] font-extrabold">{children}</h3>
      {hint && <p className="text-[13px] text-muted">{hint}</p>}
    </div>
  );
}

function ProfileBlock({ detail, path, onChanged }: BlockProps) {
  const toast = useToast();
  const s = detail.staff;
  const [name, setName] = useState(s.displayName);
  const [title, setTitle] = useState(s.title ?? '');
  const dirty = !!name.trim() && (name.trim() !== s.displayName || title.trim() !== (s.title ?? ''));
  const [busy, setBusy] = useState(false);
  const [image, setImage] = useState<ImageBitmap | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  async function save(patch: { displayName?: string; isActive?: boolean; title?: string }) {
    setBusy(true);
    try {
      await api(path(), {
        method: 'PATCH',
        json: {
          displayName: patch.displayName ?? s.displayName,
          isActive: patch.isActive ?? s.isActive,
          ...(patch.title !== undefined ? { title: patch.title } : {}),
        },
      });
      toast(he.onboarding.saved);
      onChanged();
    } catch (err) {
      const msg = describeFailure(err).form;
      toast(msg === he.errors.BUSINESS_RULE ? tt.lastActive : msg, 'error');
    } finally {
      setBusy(false);
    }
  }
  async function pick(file: File | undefined) {
    if (!file) return;
    setPhotoError(null);
    try {
      setImage(await readImage(file));
    } catch (err) {
      setPhotoError(IMAGE_ERRORS[(err as Error).message] ?? IMAGE_ERRORS.type ?? '');
    }
  }
  async function removePhoto() {
    try {
      await api(path('/photo'), { method: 'DELETE' });
      onChanged();
    } catch (err) {
      toast(describeFailure(err).form, 'error');
    }
  }
  return (
    <section>
      <div className="flex items-center gap-4">
        <Avatar name={s.displayName} photo={staffPhotoUrl(s.id, s.photoVersion)} size="lg" />
        <div className="flex flex-wrap gap-2">
          <label className="press inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-[var(--radius-control)] border border-ink/15 bg-white px-3.5 text-[14px] font-bold hover:border-ink/40 has-focus-visible:outline-3 has-focus-visible:outline-accent">
            <ImagePlus className="size-4" aria-hidden />
            {s.photoVersion ? tt.photoReplace : tt.photoAdd}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              onChange={(e) => {
                void pick(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </label>
          {s.photoVersion && (
            <Button variant="ghost" onClick={() => void removePhoto()}>
              <Trash2 className="size-4" aria-hidden />
              {tt.photoRemove}
            </Button>
          )}
        </div>
      </div>
      <FormError message={photoError} />
      <p className="mt-2 text-[13px] text-muted">{tt.photoHint}</p>
      <form
        className="mt-4 flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (dirty) void save({ displayName: name.trim(), title: title.trim() });
        }}
      >
        <Field label={tt.name}>
          {({ id }) => (
            <Input id={id} maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
          )}
        </Field>
        <Field label={tt.role} optional hint={tt.roleHint}>
          {({ id, describedBy }) => (
            <Input
              id={id}
              aria-describedby={describedBy}
              maxLength={40}
              placeholder={tt.rolePlaceholder}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          )}
        </Field>
        <Button type="submit" variant="secondary" loading={busy} disabled={!dirty} className="self-start">
          {he.services.save}
        </Button>
      </form>
      <div className="mt-4 rounded-xl bg-paper p-3">
        <Toggle
          checked={s.isActive}
          onChange={(on) => void save({ isActive: on })}
          label={tt.active}
          hint={tt.activeHint}
        />
      </div>
      <CropDialog
        image={image}
        title={tt.photoAdd}
        aspects={[{ label: '1:1', value: 1 }]}
        round
        maxSide={480}
        onCancel={() => {
          image?.close();
          setImage(null);
        }}
        onDone={async ({ blob }) => {
          try {
            await api(path('/photo'), { method: 'PUT', body: blob, contentType: blob.type });
          } catch (err) {
            throw new Error(describeFailure(err).form);
          }
          image?.close();
          setImage(null);
          toast('התמונה נשמרה');
          onChanged();
        }}
      />
    </section>
  );
}

function ServicesBlock({ bundle, detail, path, onChanged }: BlockProps) {
  const toast = useToast();
  const { data } = useLoad(
    (signal) => api<{ services: OwnerService[] }>(bizPath(bundle, '/services'), { signal }),
    [bundle.business.id],
  );
  const [all, setAll] = useState(detail.serviceIds.length === 0);
  const [picked, setPicked] = useState<Set<string>>(new Set(detail.serviceIds));
  const [busy, setBusy] = useState(false);
  const services = data?.services ?? [];
  async function save() {
    setBusy(true);
    try {
      await api(path('/services'), { method: 'PUT', json: { serviceIds: all ? [] : [...picked] } });
      toast(he.onboarding.saved);
      onChanged();
    } catch (err) {
      toast(describeFailure(err).form, 'error');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="border-t border-line pt-6">
      <BlockTitle hint={tt.servicesHint}>{tt.services}</BlockTitle>
      <div className="rounded-xl bg-paper p-3">
        <Toggle checked={all} onChange={setAll} label={tt.allServices} />
      </div>
      {!all && (
        <fieldset className="mt-3 flex flex-col gap-1">
          <legend className="sr-only">{tt.services}</legend>
          {services.map((v) => (
            <label
              key={v.id}
              className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2 hover:bg-paper"
            >
              <input
                type="checkbox"
                className="size-5 accent-[var(--color-ink)]"
                checked={picked.has(v.id)}
                onChange={(e) => {
                  const next = new Set(picked);
                  if (e.target.checked) next.add(v.id);
                  else next.delete(v.id);
                  setPicked(next);
                }}
              />
              <span className={v.isActive ? '' : 'text-muted'}>{v.name}</span>
            </label>
          ))}
        </fieldset>
      )}
      {!all && picked.size === 0 && <p className="mt-2 text-[13px] text-muted">{tt.pickOne}</p>}
      <Button
        className="mt-3"
        variant="secondary"
        loading={busy}
        disabled={!all && picked.size === 0}
        onClick={() => void save()}
      >
        {he.services.save}
      </Button>
    </section>
  );
}

function HoursBlock({ bundle, detail, path, onChanged }: BlockProps) {
  const toast = useToast();
  const [custom, setCustom] = useState(detail.hours !== null);
  const business = useLoad(
    (signal) => api<{ hours: HourRow[] }>(bizPath(bundle, '/hours'), { signal }),
    [bundle.business.id],
  );
  async function resetToBusinessHours() {
    try {
      await api(path('/hours'), { method: 'PUT', json: { useBusinessHours: true } });
      toast(he.onboarding.saved);
      onChanged();
    } catch (err) {
      toast(describeFailure(err).form, 'error');
    }
  }
  return (
    <section className="border-t border-line pt-6">
      <BlockTitle hint={tt.hoursHint}>{tt.hours}</BlockTitle>
      <div className="rounded-xl bg-paper p-3">
        <Toggle
          checked={custom}
          onChange={(on) => {
            setCustom(on);
            if (!on && detail.hours !== null) void resetToBusinessHours();
          }}
          label={tt.ownHours}
        />
      </div>
      {custom && business.data && (
        <div className="mt-3">
          <HoursEditor
            bundle={bundle}
            submitLabel={tt.saveHours}
            // Starting from the business hours is the useful default for a new schedule.
            source={{
              initial: detail.hours ?? business.data.hours,
              save: (hours) =>
                api(path('/hours'), { method: 'PUT', json: { useBusinessHours: false, hours } }),
            }}
            onSaved={onChanged}
          />
        </div>
      )}
    </section>
  );
}

function TimeOffBlock({ bundle, detail, path, onChanged }: BlockProps) {
  const toast = useToast();
  const tz = bundle.business.timezone;
  const [v, setV] = useState({ fromDate: '', toDate: '', note: '' });
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  async function add(e: FormEvent) {
    e.preventDefault();
    if (!v.fromDate) return;
    setBusy(true);
    setFormError(null);
    try {
      await api(path('/time-off'), {
        method: 'POST',
        json: { fromDate: v.fromDate, toDate: v.toDate || v.fromDate, note: v.note },
      });
      setV({ fromDate: '', toDate: '', note: '' });
      toast(he.onboarding.saved);
      onChanged();
    } catch (err) {
      setFormError(describeFailure(err).form);
    } finally {
      setBusy(false);
    }
  }
  async function remove(id: string) {
    try {
      await api(path(`/time-off/${id}`), { method: 'DELETE' });
      onChanged();
    } catch (err) {
      toast(describeFailure(err).form, 'error');
    }
  }
  return (
    <section className="border-t border-line pt-6">
      <BlockTitle hint={tt.timeOffHint}>{tt.timeOff}</BlockTitle>
      {detail.timeOff.length > 0 && (
        <ul className="mb-3 divide-y divide-line rounded-xl border border-line">
          {detail.timeOff.map((x) => (
            <li key={x.id} className="flex items-center gap-3 p-3 text-[14px]">
              <span className="min-w-0 flex-1">
                <span className="block font-bold">
                  {fmtLongDate(x.startsAt, tz)}
                  {fmtLongDate(x.endsAt - 1, tz) !== fmtLongDate(x.startsAt, tz) &&
                    ` – ${fmtLongDate(x.endsAt - 1, tz)}`}
                </span>
                {fmtTime(x.startsAt, tz) !== '00:00' && (
                  <Ltr className="block text-muted">{`${fmtTime(x.startsAt, tz)}–${fmtTime(x.endsAt, tz)}`}</Ltr>
                )}
                {x.note && <span className="block text-muted">{x.note}</span>}
              </span>
              <Button variant="ghost" size="sm" onClick={() => void remove(x.id)}>
                {tt.remove}
              </Button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={add} className="flex flex-col gap-3">
        <FormError message={formError} />
        <div className="grid grid-cols-2 gap-2">
          <Field label={tt.from}>
            {({ id }) => (
              <Input
                id={id}
                type="date"
                dir="ltr"
                value={v.fromDate}
                onChange={(e) => setV({ ...v, fromDate: e.target.value })}
              />
            )}
          </Field>
          <Field label={tt.to} optional>
            {({ id }) => (
              <Input
                id={id}
                type="date"
                dir="ltr"
                min={v.fromDate || undefined}
                value={v.toDate}
                onChange={(e) => setV({ ...v, toDate: e.target.value })}
              />
            )}
          </Field>
        </div>
        <Field label={tt.note} optional>
          {({ id }) => (
            <Input
              id={id}
              maxLength={120}
              value={v.note}
              onChange={(e) => setV({ ...v, note: e.target.value })}
            />
          )}
        </Field>
        <div>
          <Button type="submit" variant="secondary" loading={busy} disabled={!v.fromDate}>
            {tt.addTimeOff}
          </Button>
        </div>
      </form>
    </section>
  );
}
