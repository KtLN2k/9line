import {
  AREAS,
  BusinessDetailsInput,
  baseCategory,
  fieldErrors,
  formatPrice,
  GALLERY_LIMIT,
  hhmmToMinutes,
  minutesToHhmm,
  parseShekelsToAgorot,
  ServiceInput,
} from '@9line/shared';
import { he } from '@9line/shared/i18n';
import { ArrowDown, ArrowUp, Check, ImagePlus, Pencil, Plus, Trash2, X } from 'lucide-react';
import { type FormEvent, type ReactNode, useId, useState } from 'react';
import { SuggestDialog } from '../../components/SuggestDialog';
import {
  Button,
  Dialog,
  EmptyState,
  ErrorState,
  Field,
  FormError,
  Input,
  Select,
  Skeleton,
  Textarea,
} from '../../components/ui';
import { api, mediaUrl } from '../../lib/api';
import { fmtMinutes } from '../../lib/format';
import { categoryName, useTaxonomy } from '../../lib/taxonomy';
import { useToast } from '../../lib/toast';
import { useLoad } from '../../lib/useLoad';
import { type BusinessBundle, bizPath, type OwnerMedia } from './BusinessContext';
import { describeFailure, fieldMessage, shekelsFromAgorot, TimeSelect, Toggle } from './kit';

const tb = he.onboarding.business;

/** Shown under the WhatsApp field here and in onboarding. */
export const WHATSAPP_HINT = 'עם מספר, יופיע בעמוד העסק כפתור וואטסאפ. בלי מספר, הכפתור לא יופיע.';

// ───────────── Business details ─────────────
export function DetailsForm({
  bundle,
  onSaved,
  submitLabel,
  renderActions,
}: {
  bundle: BusinessBundle;
  onSaved: () => void;
  submitLabel?: string;
  /** Draw the save button elsewhere (the setup wizard's bottom bar), tied to this form by id. */
  renderActions?: (form: FormActions) => ReactNode;
}) {
  const formId = useId();
  const b = bundle.business;
  const toast = useToast();
  const [v, setV] = useState({
    name: b.name,
    category: b.categoryKey ?? b.category,
    area: b.area ?? '',
    description: b.description ?? '',
    address: b.address ?? '',
    city: b.city ?? '',
    phone: b.phone ? b.phone.replace(/^\+972/, '0') : '',
    whatsapp: b.whatsapp ? b.whatsapp.replace(/^\+972/, '0') : '',
    publicEmail: b.publicEmail ?? '',
    instagram: b.instagram ?? '',
    facebook: b.facebook ?? '',
    tiktok: b.tiktok ?? '',
    website: b.website ?? '',
  });
  const [searchListed, setSearchListed] = useState(b.searchListed ?? false);
  const [suggesting, setSuggesting] = useState(false);
  const taxonomy = useTaxonomy().data;
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) =>
    setV((s) => ({ ...s, [k]: e.target.value }));
  // The list offered: active categories, plus the business's own if the admin has since turned it off.
  const categories = taxonomy
    ? taxonomy.categories.some((c) => c.key === v.category)
      ? taxonomy.categories
      : [...taxonomy.categories, { key: v.category, label: categoryName(taxonomy, v.category) }]
    : Object.entries(he.categories).map(([key, label]) => ({ key, label }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    const parsed = BusinessDetailsInput.safeParse({
      ...v,
      category: baseCategory(v.category),
      categoryKey: v.category,
      area: v.area || null,
      searchListed,
    });
    if (!parsed.success) {
      const f = fieldErrors(parsed.error);
      setErrors(Object.fromEntries(Object.entries(f).map(([k, c]) => [k, fieldMessage(c) ?? ''])));
      setFormError(he.errors.VALIDATION_FAILED);
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      await api(bizPath(bundle, '/details'), { method: 'PATCH', json: parsed.data });
      toast(he.onboarding.saved);
      onSaved();
    } catch (err) {
      const d = describeFailure(err);
      setErrors(d.fields);
      setFormError(d.form);
    } finally {
      setBusy(false);
    }
  }

  const input = (
    k: keyof typeof v,
    label: string,
    props: Record<string, unknown> = {},
    optional = true,
    hint?: string,
  ) => (
    <Field label={label} error={errors[k]} optional={optional} hint={hint}>
      {({ id, describedBy, invalid }) => (
        <Input
          id={id}
          aria-describedby={describedBy}
          aria-invalid={invalid}
          value={v[k]}
          onChange={set(k)}
          {...props}
        />
      )}
    </Field>
  );

  return (
    <form id={formId} onSubmit={submit} noValidate className="flex flex-col gap-4">
      <FormError message={formError} />
      <div className="grid gap-4 sm:grid-cols-2">
        {input('name', tb.name, { autoComplete: 'organization', required: true, maxLength: 80 }, false)}
        <Field label={tb.category} error={errors.category}>
          {({ id, describedBy, invalid }) => (
            <Select
              id={id}
              aria-describedby={describedBy}
              aria-invalid={invalid}
              value={v.category}
              onChange={set('category')}
            >
              {categories.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </div>
      <p className="-mt-2 text-[13px] text-muted">
        לא מוצאים את סוג העסק?{' '}
        <button
          type="button"
          className="font-bold underline underline-offset-4"
          onClick={() => setSuggesting(true)}
        >
          הצעה לקטגוריה חדשה
        </button>
      </p>
      <Field label={tb.description} error={errors.description} optional hint={tb.descriptionHint}>
        {({ id, describedBy, invalid }) => (
          <Textarea
            id={id}
            aria-describedby={describedBy}
            aria-invalid={invalid}
            value={v.description}
            onChange={set('description')}
            maxLength={600}
            rows={3}
          />
        )}
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        {input('address', tb.address, { autoComplete: 'street-address', maxLength: 160 })}
        {input('city', tb.city, { autoComplete: 'address-level2', maxLength: 60 })}
        <Field label="אזור בארץ" error={errors.area} optional hint="כך לקוחות ימצאו את העסק בחיפוש לפי אזור.">
          {({ id, describedBy, invalid }) => (
            <Select
              id={id}
              aria-describedby={describedBy}
              aria-invalid={invalid}
              value={v.area}
              onChange={set('area')}
            >
              <option value="">לא נבחר</option>
              {AREAS.map((a) => (
                <option key={a.key} value={a.key}>
                  {a.label}
                </option>
              ))}
            </Select>
          )}
        </Field>
        {input('phone', tb.phone, { type: 'tel', inputMode: 'tel', dir: 'ltr', autoComplete: 'tel' })}
        <div>
          {input(
            'whatsapp',
            'וואטסאפ',
            { type: 'tel', inputMode: 'tel', dir: 'ltr', placeholder: '05X-XXX-XXXX' },
            true,
            WHATSAPP_HINT,
          )}
          {v.phone.trim() && !v.whatsapp.trim() && (
            <button
              type="button"
              className="mt-1.5 cursor-pointer text-[13px] font-bold text-accent-ink underline-offset-4 hover:underline"
              onClick={() => setV((s) => ({ ...s, whatsapp: s.phone }))}
            >
              אותו מספר כמו הטלפון
            </button>
          )}
        </div>
        {input('publicEmail', tb.email, {
          type: 'email',
          inputMode: 'email',
          dir: 'ltr',
          autoComplete: 'email',
        })}
        {input('website', tb.website, { type: 'url', inputMode: 'url', dir: 'ltr', placeholder: 'https://' })}
      </div>
      <fieldset className="grid gap-4 sm:grid-cols-3">
        <legend className="mb-1 text-[15px] font-bold">
          {he.business.followUs}
          <span className="mt-0.5 block text-[13px] font-normal text-muted">{tb.socialHint}</span>
        </legend>
        {input('instagram', tb.instagram, { dir: 'ltr', placeholder: '@' })}
        {input('facebook', tb.facebook, { dir: 'ltr', placeholder: 'facebook.com/…' })}
        {input('tiktok', tb.tiktok, { dir: 'ltr', placeholder: '@' })}
      </fieldset>
      <Toggle
        checked={searchListed}
        onChange={setSearchListed}
        label="להופיע בחיפוש העסקים של 9line"
        hint="כשהחיפוש ייפתח ללקוחות, הם יוכלו למצוא את העסק לפי סוג העסק, סוג השירות והאזור. הקישור הישיר לעמוד העסק עובד בכל מקרה."
      />
      {renderActions ? (
        renderActions({ busy, formId })
      ) : (
        <div>
          <Button type="submit" variant="primary" loading={busy}>
            {submitLabel ?? he.services.save}
          </Button>
        </div>
      )}
      <SuggestDialog
        open={suggesting}
        onClose={() => setSuggesting(false)}
        categories={categories}
        initialCategoryKey={v.category}
      />
    </form>
  );
}

// ───────────── Media ─────────────
const MAX_BYTES = 600 * 1024;
const MAX_DIM: Record<OwnerMedia['kind'], number> = { logo: 512, cover: 1800, gallery: 1400 };

/** Resize and re-encode in the browser so uploads stay small and carry no EXIF (location) data. */
export async function prepareImage(
  file: File,
  kind: OwnerMedia['kind'],
): Promise<{ blob: Blob; w: number; h: number }> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error('type');
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_DIM[kind] / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas');
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  for (const q of [0.86, 0.78, 0.68, 0.56]) {
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/webp', q));
    if (blob && blob.type === 'image/webp' && blob.size <= MAX_BYTES) return { blob, w, h };
    if (blob && blob.type !== 'image/webp') {
      // Browser without WebP encoding: fall back to JPEG.
      const jpeg = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', q));
      if (jpeg && jpeg.size <= MAX_BYTES) return { blob: jpeg, w, h };
    }
  }
  throw new Error('too_large');
}

function UploadButton({
  bundle,
  kind,
  label,
  onDone,
  defaultAlt,
  max = 1,
}: {
  bundle: BusinessBundle;
  kind: OwnerMedia['kind'];
  label: string;
  onDone: (ids: string[]) => void;
  /** Alt text for the n-th photo of this upload (1-based). */
  defaultAlt: (n: number) => string;
  /** How many photos may be chosen at once (gallery: the free places left). */
  max?: number;
}) {
  const toast = useToast();
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function onFiles(list: File[]) {
    if (list.length === 0) return;
    const files = list.slice(0, Math.max(1, max));
    setError(null);
    setProgress({ done: 0, total: files.length });
    const ids: string[] = [];
    let failed = 0;
    let lastError: string | null = null;
    for (const [i, file] of files.entries()) {
      try {
        const { blob, w, h } = await prepareImage(file, kind);
        const qs = new URLSearchParams({ kind, alt: defaultAlt(i + 1), w: String(w), h: String(h) });
        const r = await api<{ id: string }>(bizPath(bundle, `/media?${qs}`), {
          method: 'POST',
          body: blob,
          contentType: blob.type,
        });
        ids.push(r.id);
      } catch (err) {
        failed++;
        const code = (err as Error).message;
        lastError =
          code === 'type' || code === 'too_large' ? (fieldMessage(code) ?? '') : describeFailure(err).form;
      }
      setProgress({ done: i + 1, total: files.length });
    }
    setProgress(null);
    if (ids.length > 0) {
      toast(ids.length === 1 ? 'התמונה עלתה' : `${ids.length} תמונות עלו`);
      onDone(ids);
    }
    if (failed > 0)
      setError(files.length > 1 ? `${failed} מהתמונות לא עלו. ${lastError ?? ''}`.trim() : lastError);
    if (list.length > files.length)
      toast(`נבחרו ${list.length} תמונות, ויש מקום ל־${files.length} בלבד`, 'error');
  }
  const busy = progress !== null;
  return (
    <div className="flex flex-col gap-1">
      <label
        className={`press inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-[var(--radius-control)] border border-ink/15 bg-white px-4 text-[15px] font-bold hover:border-ink/40 has-focus-visible:ring-3 has-focus-visible:ring-accent/60 ${busy ? 'pointer-events-none opacity-60' : ''}`}
      >
        <ImagePlus className="size-5" aria-hidden />
        {progress
          ? progress.total > 1
            ? `מעלים ${Math.min(progress.done + 1, progress.total)} מתוך ${progress.total}…`
            : 'מעלים…'
          : label}
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="sr-only"
          multiple={max > 1}
          disabled={busy}
          onChange={(e) => {
            void onFiles([...(e.target.files ?? [])]);
            e.target.value = '';
          }}
        />
      </label>
      {max > 1 && !busy && <p className="text-[12.5px] text-muted">אפשר לבחור כמה תמונות בבת אחת.</p>}
      {error && (
        <p role="alert" className="text-[13px] font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

export type MediaPartKind = 'logo' | 'cover' | 'gallery';

/** One kind of business photo: the profile picture, the cover, or the gallery. */
export function MediaPart({
  bundle,
  onChanged,
  part,
  heading = true,
}: {
  bundle: BusinessBundle;
  onChanged: () => void;
  part: MediaPartKind;
  /** The part's own small heading (off where a folded section already names it). */
  heading?: boolean;
}) {
  const toast = useToast();
  const b = bundle.business;
  const logo = bundle.media.find((m) => m.id === b.logoMediaId) ?? null;
  const cover = bundle.media.find((m) => m.id === b.coverMediaId) ?? null;
  const gallery = bundle.media.filter((m) => m.kind === 'gallery');
  async function remove(id: string) {
    try {
      await api(bizPath(bundle, `/media/${id}`), { method: 'DELETE' });
      toast('התמונה הוסרה');
      onChanged();
    } catch (err) {
      toast(describeFailure(err).form, 'error');
    }
  }
  const thumb = (m: OwnerMedia, cls: string) => (
    <div className={`relative overflow-hidden rounded-xl border border-line bg-paper ${cls}`}>
      <img
        src={mediaUrl(m.id)}
        alt={m.alt}
        loading="lazy"
        decoding="async"
        className="size-full object-cover"
      />
      <button
        type="button"
        onClick={() => void remove(m.id)}
        aria-label={`הסרת התמונה: ${m.alt}`}
        className="press absolute top-1.5 end-1.5 flex size-9 items-center justify-center rounded-full bg-white/95 text-ink shadow-sm hover:bg-white"
      >
        <X className="size-4" aria-hidden />
      </button>
    </div>
  );
  if (part === 'logo')
    return (
      <div className="flex flex-col gap-2">
        {heading && <h3 className="text-[15px] font-bold">תמונת פרופיל או לוגו</h3>}
        {logo ? (
          thumb(logo, 'size-28')
        ) : (
          <div className="flex size-28 items-center justify-center rounded-xl border border-dashed border-field/60 bg-paper text-[2rem] font-black text-muted">
            {b.name.slice(0, 1)}
          </div>
        )}
        <div>
          <UploadButton
            bundle={bundle}
            kind="logo"
            label={logo ? 'החלפת תמונת העסק' : 'העלאת לוגו או תמונה'}
            onDone={onChanged}
            defaultAlt={() => `הלוגו של ${b.name}`}
          />
        </div>
      </div>
    );
  if (part === 'cover')
    return (
      <div className="flex min-w-0 flex-col gap-2">
        {heading && <h3 className="text-[15px] font-bold">תמונת שער</h3>}
        {cover ? (
          thumb(cover, 'aspect-[3/1] w-full')
        ) : (
          <div className="flex aspect-[3/1] w-full items-center justify-center rounded-xl border border-dashed border-field/60 bg-paper text-[14px] text-muted">
            מומלץ 1800×600
          </div>
        )}
        <div>
          <UploadButton
            bundle={bundle}
            kind="cover"
            label={cover ? 'החלפה' : 'העלאת תמונת שער'}
            onDone={onChanged}
            defaultAlt={() => `תמונת שער של ${b.name}`}
          />
        </div>
      </div>
    );
  return (
    <div className="flex flex-col gap-2">
      {heading && (
        <h3 className="text-[15px] font-bold">
          גלריה{' '}
          <span className="font-normal text-muted">
            ({gallery.length}/{GALLERY_LIMIT})
          </span>
        </h3>
      )}
      {gallery.length > 0 && (
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
          {gallery.map((m) => (
            <li key={m.id}>{thumb(m, 'aspect-square w-full')}</li>
          ))}
        </ul>
      )}
      {gallery.length < GALLERY_LIMIT ? (
        <div>
          <UploadButton
            bundle={bundle}
            kind="gallery"
            label="הוספת תמונות לגלריה"
            onDone={onChanged}
            max={GALLERY_LIMIT - gallery.length}
            defaultAlt={(n) => `עבודה של ${b.name} · תמונה ${gallery.length + n}`}
          />
        </div>
      ) : (
        <p className="text-[13px] text-muted">הגלריה מלאה. כדי להוסיף, הסירו תמונה.</p>
      )}
    </div>
  );
}

/** Profile picture, cover and gallery together. */
export function MediaManager({ bundle, onChanged }: { bundle: BusinessBundle; onChanged: () => void }) {
  return (
    <div className="flex flex-col gap-6">
      <p className="text-[14px] text-muted">{MEDIA_NOTE}</p>
      <div className="grid gap-6 sm:grid-cols-[auto_1fr]">
        <MediaPart bundle={bundle} onChanged={onChanged} part="logo" />
        <MediaPart bundle={bundle} onChanged={onChanged} part="cover" />
      </div>
      <MediaPart bundle={bundle} onChanged={onChanged} part="gallery" />
    </div>
  );
}

export const MEDIA_NOTE = 'JPG, PNG או WebP. התמונות מוקטנות ונשמרות בפורמט WebP, בלי נתוני מיקום.';

// ───────────── Services ─────────────
export interface OwnerService {
  id: string;
  name: string;
  description: string | null;
  durationMinutes: number;
  bufferAfterMinutes: number;
  priceAgorot: number;
  priceIsFrom: boolean;
  isActive: boolean;
  combinable: boolean;
  sortOrder: number;
  imageMediaId: string | null;
  serviceTypeKey: string | null;
}

const ts = he.services;

/** Pick a service photo from the business's own photos, or upload a new one to the gallery. */
function ServiceImagePicker({
  bundle,
  value,
  onChange,
  serviceName,
}: {
  bundle: BusinessBundle;
  value: string | null;
  onChange: (id: string | null) => void;
  serviceName: string;
}) {
  const [uploaded, setUploaded] = useState<string[]>([]);
  const photos = [
    ...bundle.media.filter((m) => m.kind === 'cover' || m.kind === 'gallery').map((m) => m.id),
    ...uploaded,
  ].filter((id, i, all) => all.indexOf(id) === i);
  const option = (selected: boolean) =>
    `press relative flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border-2 transition-colors duration-[var(--duration-fast)] ${
      selected ? 'border-accent' : 'border-line hover:border-ink/40'
    }`;
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-[15px] font-bold">
        תמונת השירות <span className="font-normal text-muted">(רשות)</span>
      </legend>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          aria-pressed={value === null}
          onClick={() => onChange(null)}
          className={`${option(value === null)} bg-paper text-[12px] font-bold text-muted`}
        >
          ללא
        </button>
        {photos.map((id, i) => (
          <button
            key={id}
            type="button"
            aria-pressed={value === id}
            aria-label={`תמונה ${i + 1}`}
            onClick={() => onChange(id)}
            className={option(value === id)}
          >
            <img src={mediaUrl(id)} alt="" className="size-full object-cover" loading="lazy" />
            {value === id && (
              <span className="absolute end-1 top-1 flex size-5 items-center justify-center rounded-full bg-accent">
                <Check className="size-3.5 text-ink" strokeWidth={3} aria-hidden />
              </span>
            )}
          </button>
        ))}
      </div>
      <UploadButton
        bundle={bundle}
        kind="gallery"
        label="העלאת תמונה חדשה"
        defaultAlt={() => serviceName || 'תמונת שירות'}
        onDone={([id]) => {
          if (!id) return;
          setUploaded((u) => [...u, id]);
          onChange(id);
        }}
      />
      <p className="text-[13px] text-muted">תמונה חדשה נשמרת גם בגלריה של העסק.</p>
    </fieldset>
  );
}

function ServiceDialog({
  bundle,
  service,
  open,
  onClose,
  onSaved,
}: {
  bundle: BusinessBundle;
  service: OwnerService | null;
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [v, setV] = useState(() => ({
    name: service?.name ?? '',
    description: service?.description ?? '',
    price: service ? shekelsFromAgorot(service.priceAgorot) : '',
    priceIsFrom: service?.priceIsFrom ?? false,
    duration: String(service?.durationMinutes ?? 30),
    buffer: String(service?.bufferAfterMinutes ?? 0),
    isActive: service?.isActive ?? true,
    combinable: service?.combinable ?? false,
    imageMediaId: service?.imageMediaId ?? null,
    serviceTypeKey: service?.serviceTypeKey ?? '',
  }));
  const taxonomy = useTaxonomy().data;
  const businessCategory = bundle.business.categoryKey ?? bundle.business.category;
  const types = (taxonomy?.serviceTypes ?? []).filter((t) => t.categoryKey === businessCategory);
  const initialType = service?.serviceTypeKey ?? '';
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const price = parseShekelsToAgorot(v.price || '0');
    const parsed = ServiceInput.safeParse({
      name: v.name,
      description: v.description,
      priceAgorot: price ?? -1,
      priceIsFrom: v.priceIsFrom,
      durationMinutes: Number(v.duration),
      bufferAfterMinutes: Number(v.buffer || 0),
      isActive: v.isActive,
      combinable: v.combinable,
      imageMediaId: v.imageMediaId,
      // Sent only when changed, so a type the admin later turned off stays on the service.
      ...(v.serviceTypeKey !== initialType ? { serviceTypeKey: v.serviceTypeKey || null } : {}),
    });
    if (!parsed.success) {
      const f = fieldErrors(parsed.error);
      setErrors({
        name: f.name ? ts.errors.name : '',
        price: f.priceAgorot ? ts.errors.price : '',
        duration: f.durationMinutes ? ts.errors.duration : '',
        buffer: f.bufferAfterMinutes ? (fieldMessage(f.bufferAfterMinutes) ?? '') : '',
      });
      setFormError(he.errors.VALIDATION_FAILED);
      return;
    }
    setErrors({});
    setFormError(null);
    setBusy(true);
    try {
      if (service)
        await api(bizPath(bundle, `/services/${service.id}`), { method: 'PATCH', json: parsed.data });
      else await api(bizPath(bundle, '/services'), { method: 'POST', json: parsed.data });
      toast(he.onboarding.saved);
      onSaved();
      onClose();
    } catch (err) {
      setFormError(describeFailure(err).form);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={service ? ts.edit : ts.add}
      footer={
        <>
          <Button type="submit" form="service-form" variant="primary" loading={busy}>
            {ts.save}
          </Button>
          <Button variant="ghost" onClick={onClose}>
            {ts.cancel}
          </Button>
        </>
      }
    >
      <form id="service-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
        <FormError message={formError} />
        <Field label={ts.name} error={errors.name || null}>
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              aria-describedby={describedBy}
              aria-invalid={invalid}
              value={v.name}
              maxLength={80}
              onChange={(e) => setV({ ...v, name: e.target.value })}
            />
          )}
        </Field>
        <Field label={ts.description} optional>
          {({ id }) => (
            <Textarea
              id={id}
              rows={2}
              maxLength={300}
              value={v.description}
              onChange={(e) => setV({ ...v, description: e.target.value })}
            />
          )}
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={ts.price} error={errors.price || null}>
            {({ id, describedBy, invalid }) => (
              <Input
                id={id}
                aria-describedby={describedBy}
                aria-invalid={invalid}
                inputMode="decimal"
                dir="ltr"
                value={v.price}
                onChange={(e) => setV({ ...v, price: e.target.value })}
              />
            )}
          </Field>
          <Field label={ts.duration} error={errors.duration || null}>
            {({ id, describedBy, invalid }) => (
              <Select
                id={id}
                aria-describedby={describedBy}
                aria-invalid={invalid}
                value={v.duration}
                onChange={(e) => setV({ ...v, duration: e.target.value })}
              >
                {[10, 15, 20, 25, 30, 40, 45, 50, 60, 75, 90, 105, 120, 150, 180, 240].map((m) => (
                  <option key={m} value={m}>
                    {fmtMinutes(m)}
                  </option>
                ))}
                {![10, 15, 20, 25, 30, 40, 45, 50, 60, 75, 90, 105, 120, 150, 180, 240].includes(
                  Number(v.duration),
                ) && <option value={v.duration}>{fmtMinutes(Number(v.duration))}</option>}
              </Select>
            )}
          </Field>
        </div>
        <Field label={ts.bufferAfter} hint={ts.bufferHint} error={errors.buffer || null}>
          {({ id, describedBy, invalid }) => (
            <Select
              id={id}
              aria-describedby={describedBy}
              aria-invalid={invalid}
              value={v.buffer}
              onChange={(e) => setV({ ...v, buffer: e.target.value })}
            >
              {[0, 5, 10, 15, 20, 30, 45, 60].map((m) => (
                <option key={m} value={m}>
                  {m === 0 ? 'ללא' : fmtMinutes(m)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        {(types.length > 0 || v.serviceTypeKey) && (
          <Field label="סוג השירות" optional hint="לחיפוש העסקים: לקוחות מחפשים לפי סוגי השירות האלה.">
            {({ id, describedBy }) => (
              <Select
                id={id}
                aria-describedby={describedBy}
                value={v.serviceTypeKey}
                onChange={(e) => setV({ ...v, serviceTypeKey: e.target.value })}
              >
                <option value="">לא נבחר</option>
                {types.map((t) => (
                  <option key={t.key} value={t.key}>
                    {t.label}
                  </option>
                ))}
                {v.serviceTypeKey && !types.some((t) => t.key === v.serviceTypeKey) && (
                  <option value={v.serviceTypeKey}>הסוג הנוכחי</option>
                )}
              </Select>
            )}
          </Field>
        )}
        <ServiceImagePicker
          bundle={bundle}
          value={v.imageMediaId}
          onChange={(imageMediaId) => setV({ ...v, imageMediaId })}
          serviceName={v.name}
        />
        <Toggle
          checked={v.priceIsFrom}
          onChange={(x) => setV({ ...v, priceIsFrom: x })}
          label={ts.priceIsFrom}
        />
        <Toggle
          checked={v.combinable}
          onChange={(x) => setV({ ...v, combinable: x })}
          label={ts.combinable}
          hint={ts.combinableHint}
        />
        <Toggle checked={v.isActive} onChange={(x) => setV({ ...v, isActive: x })} label={ts.active} />
      </form>
    </Dialog>
  );
}

export function ServicesEditor({
  bundle,
  onChanged,
}: {
  bundle: BusinessBundle;
  onChanged?: (count: number) => void;
}) {
  const toast = useToast();
  const { data, error, loading, reload } = useLoad(
    (signal) =>
      api<{ services: OwnerService[] }>(bizPath(bundle, '/services'), { signal }).then((r) => {
        onChanged?.(r.services.filter((s) => s.isActive).length);
        return r.services;
      }),
    [bundle.business.id],
  );
  const [editing, setEditing] = useState<OwnerService | 'new' | null>(null);
  const [confirmArchive, setConfirmArchive] = useState<OwnerService | null>(null);

  async function move(index: number, dir: -1 | 1) {
    if (!data) return;
    const ids = data.map((s) => s.id);
    const j = index + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[index], ids[j]] = [ids[j] as string, ids[index] as string];
    try {
      await api(bizPath(bundle, '/services/reorder'), { method: 'POST', json: { ids } });
      reload();
    } catch (err) {
      toast(describeFailure(err).form, 'error');
    }
  }
  async function toggle(s: OwnerService) {
    try {
      await api(bizPath(bundle, `/services/${s.id}`), {
        method: 'PATCH',
        json: {
          name: s.name,
          description: s.description,
          durationMinutes: s.durationMinutes,
          bufferAfterMinutes: s.bufferAfterMinutes,
          priceAgorot: s.priceAgorot,
          priceIsFrom: s.priceIsFrom,
          isActive: !s.isActive,
          combinable: s.combinable,
        },
      });
      reload();
    } catch (err) {
      toast(describeFailure(err).form, 'error');
    }
  }
  async function archive(s: OwnerService) {
    try {
      await api(bizPath(bundle, `/services/${s.id}`), { method: 'DELETE' });
      toast('השירות הוסר');
      setConfirmArchive(null);
      reload();
    } catch (err) {
      toast(describeFailure(err).form, 'error');
    }
  }

  if (loading && !data) return <Skeleton className="h-40 w-full rounded-xl" />;
  if (error) return <ErrorState message={error.message} onRetry={reload} />;
  const services = data ?? [];
  return (
    <div className="flex flex-col gap-3">
      {services.length === 0 ? (
        <EmptyState title={ts.empty} body={ts.emptyBody}>
          <Button variant="primary" onClick={() => setEditing('new')}>
            <Plus className="size-5" aria-hidden />
            {ts.add}
          </Button>
        </EmptyState>
      ) : (
        <>
          <ul className="divide-y divide-line rounded-[var(--radius-card)] border border-line/70 bg-white shadow-card">
            {services.map((s, i) => (
              <li key={s.id} className="flex flex-wrap items-center gap-3 p-3 sm:p-4">
                <div className="flex-1">
                  <p className="flex flex-wrap items-center gap-2 text-[16px] font-bold">
                    {s.name}
                    {!s.isActive && (
                      <span className="rounded-full bg-paper px-2 py-0.5 text-[12px] font-bold text-muted">
                        {ts.inactive}
                      </span>
                    )}
                    {s.combinable && (
                      <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[12px] font-bold text-accent-ink">
                        {ts.combinableTag}
                      </span>
                    )}
                  </p>
                  <p className="text-[14px] text-muted">
                    {fmtMinutes(s.durationMinutes)} · {s.priceIsFrom ? he.business.priceFrom : ''}
                    {formatPrice(s.priceAgorot)}
                    {s.bufferAfterMinutes > 0 && ` · התארגנות ${fmtMinutes(s.bufferAfterMinutes)}`}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => void toggle(s)}
                    aria-label={`${s.isActive ? 'השהיה' : 'הפעלה'}: ${s.name}`}
                  >
                    {s.isActive ? 'השהיה' : 'הפעלה'}
                  </Button>
                  <button
                    type="button"
                    className="press flex size-10 items-center justify-center rounded-lg hover:bg-ink/5 disabled:opacity-30"
                    onClick={() => void move(i, -1)}
                    disabled={i === 0}
                    aria-label={`הזזת ${s.name} למעלה`}
                  >
                    <ArrowUp className="size-4" aria-hidden />
                  </button>
                  <button
                    type="button"
                    className="press flex size-10 items-center justify-center rounded-lg hover:bg-ink/5 disabled:opacity-30"
                    onClick={() => void move(i, 1)}
                    disabled={i === services.length - 1}
                    aria-label={`הזזת ${s.name} למטה`}
                  >
                    <ArrowDown className="size-4" aria-hidden />
                  </button>
                  <button
                    type="button"
                    className="press flex size-10 items-center justify-center rounded-lg hover:bg-ink/5"
                    onClick={() => setEditing(s)}
                    aria-label={`עריכת ${s.name}`}
                  >
                    <Pencil className="size-4" aria-hidden />
                  </button>
                  <button
                    type="button"
                    className="press flex size-10 items-center justify-center rounded-lg text-danger hover:bg-danger/5"
                    onClick={() => setConfirmArchive(s)}
                    aria-label={`הסרת ${s.name}`}
                  >
                    <Trash2 className="size-4" aria-hidden />
                  </button>
                </div>
              </li>
            ))}
          </ul>
          <div>
            <Button variant="secondary" onClick={() => setEditing('new')}>
              <Plus className="size-5" aria-hidden />
              {ts.add}
            </Button>
          </div>
        </>
      )}
      {editing && (
        <ServiceDialog
          key={editing === 'new' ? 'new' : editing.id}
          open
          bundle={bundle}
          service={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={reload}
        />
      )}
      <Dialog
        open={!!confirmArchive}
        onClose={() => setConfirmArchive(null)}
        title={ts.archive}
        variant="modal"
        size="sm"
        footer={
          <>
            <Button variant="danger" onClick={() => confirmArchive && void archive(confirmArchive)}>
              {ts.archive}
            </Button>
            <Button variant="ghost" onClick={() => setConfirmArchive(null)}>
              {ts.cancel}
            </Button>
          </>
        }
      >
        <p>{ts.archiveConfirm}</p>
      </Dialog>
    </div>
  );
}

/** What a form hands to a save button drawn outside it (the setup wizard's bottom bar). */
export interface FormActions {
  busy: boolean;
  formId: string;
}

// ───────────── Weekly hours ─────────────
interface Range {
  start: string;
  end: string;
}
type Week = Range[][];
const ta = he.availability;

function toWeek(rows: { weekday: number; startMinute: number; endMinute: number }[]): Week {
  const week: Week = Array.from({ length: 7 }, () => []);
  for (const r of rows)
    week[r.weekday]?.push({ start: minutesToHhmm(r.startMinute), end: minutesToHhmm(r.endMinute) });
  return week;
}

const DEFAULT_WEEK: Week = [0, 1, 2, 3, 4, 5, 6].map((d) =>
  d === 6 ? [] : d === 5 ? [{ start: '09:00', end: '14:00' }] : [{ start: '09:00', end: '19:00' }],
);

export interface HourRow {
  weekday: number;
  startMinute: number;
  endMinute: number;
}

export function HoursEditor({
  bundle,
  onSaved,
  submitLabel,
  source,
  renderActions,
}: {
  bundle: BusinessBundle;
  onSaved?: () => void;
  submitLabel?: string;
  /** Edit another set of hours (e.g. one staff member's) instead of the business opening hours. */
  source?: { initial: HourRow[]; save: (hours: HourRow[]) => Promise<unknown> };
  /** Draw the save button elsewhere (the setup wizard's bottom bar), tied to this form by id. */
  renderActions?: (form: FormActions) => ReactNode;
}) {
  const formId = useId();
  const toast = useToast();
  const { data, error, loading, reload } = useLoad(
    (signal) =>
      source
        ? Promise.resolve({ hours: source.initial })
        : api<{ hours: HourRow[] }>(bizPath(bundle, '/hours'), { signal }),
    [bundle.business.id, !!source],
  );
  const [week, setWeek] = useState<Week | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const current = week ?? (data ? (data.hours.length ? toWeek(data.hours) : DEFAULT_WEEK) : null);

  if (loading && !data) return <Skeleton className="h-72 w-full rounded-xl" />;
  if (error || !current)
    return <ErrorState message={error?.message ?? he.errors.INTERNAL} onRetry={reload} />;

  const update = (d: number, fn: (ranges: Range[]) => Range[]) =>
    setWeek(current.map((r, i) => (i === d ? fn(r) : r)));

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!current) return;
    const hours: { weekday: number; startMinute: number; endMinute: number }[] = [];
    for (let d = 0; d < 7; d++) {
      for (const r of current[d] ?? []) {
        const s = hhmmToMinutes(r.start);
        const en = r.end === '24:00' ? 1440 : hhmmToMinutes(r.end);
        if (s == null || en == null || en <= s) {
          setFormError(`${he.weekdays[d]}: ${ta.invalidRange}`);
          return;
        }
        if (s % 5 || en % 5) {
          setFormError(`${he.weekdays[d]}: השעות צריכות להיות בכפולות של 5 דקות.`);
          return;
        }
        hours.push({ weekday: d, startMinute: s, endMinute: en });
      }
      const day = hours.filter((h) => h.weekday === d).sort((a, b) => a.startMinute - b.startMinute);
      for (let i = 1; i < day.length; i++) {
        if ((day[i]?.startMinute ?? 0) < (day[i - 1]?.endMinute ?? 0)) {
          setFormError(`${he.weekdays[d]}: ${ta.overlap}`);
          return;
        }
      }
    }
    setFormError(null);
    setBusy(true);
    try {
      if (source) await source.save(hours);
      else await api(bizPath(bundle, '/hours'), { method: 'PUT', json: { hours } });
      toast(ta.saved);
      onSaved?.();
    } catch (err) {
      setFormError(describeFailure(err).form);
    } finally {
      setBusy(false);
    }
  }

  const openDays = current.filter((r) => r.length > 0).length;
  return (
    <form id={formId} onSubmit={save} noValidate className="flex flex-col gap-3">
      <FormError message={formError} />
      <p className="hours-summary" aria-live="polite">
        {openDays === 0
          ? 'העסק סגור בכל הימים'
          : openDays === 7
            ? 'פתוח כל השבוע'
            : `פתוח ${openDays} ימים בשבוע`}
      </p>
      <ul className="hours-week">
        {current.map((ranges, d) => {
          const open = ranges.length > 0;
          return (
            // biome-ignore lint/suspicious/noArrayIndexKey: weekdays are a fixed list
            <li key={d} className="hours-day" data-open={open || undefined}>
              <div className="hours-day-head">
                <span className="hours-day-badge" aria-hidden>
                  {he.weekdaysShort[d]}
                </span>
                <span className="hours-day-name">{he.weekdays[d]}</span>
                <span className="ms-auto">
                  <Toggle
                    checked={open}
                    onChange={(on) => update(d, () => (on ? [{ start: '09:00', end: '18:00' }] : []))}
                    label={open ? 'פתוח' : ta.closed}
                    srPrefix={he.weekdays[d]}
                  />
                </span>
              </div>
              {open && (
                <div className="hours-ranges">
                  {ranges.map((r, i) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: ranges have no identity
                    <div key={i} className="hours-range">
                      <div className="hours-time">
                        <span className="hours-time-cap" aria-hidden>
                          {i === 0 ? 'פתיחה' : 'חזרה'}
                        </span>
                        <label
                          className="sr-only"
                          htmlFor={`h-${d}-${i}-s`}
                        >{`${he.weekdays[d]} ${ta.from}`}</label>
                        <TimeSelect
                          id={`h-${d}-${i}-s`}
                          className="w-full"
                          value={r.start}
                          onChange={(val) =>
                            update(d, (rs) => rs.map((x, j) => (j === i ? { ...x, start: val } : x)))
                          }
                        />
                      </div>
                      <span className="hours-range-dash" aria-hidden>
                        –
                      </span>
                      <div className="hours-time">
                        <span className="hours-time-cap" aria-hidden>
                          {i === ranges.length - 1 ? 'סגירה' : 'הפסקה'}
                        </span>
                        <label
                          className="sr-only"
                          htmlFor={`h-${d}-${i}-e`}
                        >{`${he.weekdays[d]} ${ta.to}`}</label>
                        <TimeSelect
                          id={`h-${d}-${i}-e`}
                          className="w-full"
                          allowEndOfDay
                          value={r.end}
                          onChange={(val) =>
                            update(d, (rs) => rs.map((x, j) => (j === i ? { ...x, end: val } : x)))
                          }
                        />
                      </div>
                      <button
                        type="button"
                        className="hours-remove press"
                        aria-label={`${ta.removeRange} (${he.weekdays[d]})`}
                        onClick={() => update(d, (rs) => rs.filter((_, j) => j !== i))}
                      >
                        <X className="size-4" aria-hidden />
                      </button>
                    </div>
                  ))}
                  {ranges.length < 4 && (
                    <button
                      type="button"
                      className="hours-add press"
                      onClick={() =>
                        update(d, (rs) => [...rs, { start: rs.at(-1)?.end ?? '12:00', end: '20:00' }])
                      }
                    >
                      <Plus className="size-4" aria-hidden />
                      הוספת הפסקה
                      <span className="sr-only"> ({he.weekdays[d]})</span>
                    </button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <p className="text-[13px] text-muted">
        כדי להגדיר הפסקה, פצלו את היום לשני טווחים (למשל 09:00–13:00 ו־14:00–19:00).
      </p>
      {renderActions ? (
        renderActions({ busy, formId })
      ) : (
        <div>
          <Button type="submit" variant="primary" loading={busy}>
            {submitLabel ?? ta.save}
          </Button>
        </div>
      )}
    </form>
  );
}

// ───────────── Vacations & special days ─────────────
interface ExceptionRow {
  id: string;
  kind: 'closed' | 'open';
  startsAt: number;
  endsAt: number;
  note: string | null;
}

export function ExceptionsEditor({ bundle }: { bundle: BusinessBundle }) {
  const toast = useToast();
  const { data, reload } = useLoad(
    (signal) => api<{ exceptions: ExceptionRow[] }>(bizPath(bundle, '/hours'), { signal }),
    [bundle.business.id],
  );
  const [v, setV] = useState({
    fromDate: '',
    toDate: '',
    partial: false,
    start: '10:00',
    end: '14:00',
    note: '',
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fmt = (ms: number) =>
    new Intl.DateTimeFormat('he-IL', {
      timeZone: bundle.business.timezone,
      day: 'numeric',
      month: 'numeric',
      year: 'numeric',
    }).format(ms);
  const fmtT = (ms: number) =>
    new Intl.DateTimeFormat('he-IL', {
      timeZone: bundle.business.timezone,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(ms);

  async function add(e: FormEvent) {
    e.preventDefault();
    if (!v.fromDate) {
      setFormError('נא לבחור תאריך.');
      return;
    }
    setBusy(true);
    setFormError(null);
    try {
      await api(bizPath(bundle, '/exceptions'), {
        method: 'POST',
        json: {
          kind: 'closed',
          fromDate: v.fromDate,
          toDate: v.partial ? v.fromDate : v.toDate || v.fromDate,
          startMinute: v.partial ? hhmmToMinutes(v.start) : null,
          endMinute: v.partial ? hhmmToMinutes(v.end) : null,
          note: v.note,
        },
      });
      toast(he.onboarding.saved);
      setV({ ...v, fromDate: '', toDate: '', note: '' });
      reload();
    } catch (err) {
      setFormError(describeFailure(err).form);
    } finally {
      setBusy(false);
    }
  }
  async function remove(id: string) {
    try {
      await api(bizPath(bundle, `/exceptions/${id}`), { method: 'DELETE' });
      reload();
    } catch (err) {
      toast(describeFailure(err).form, 'error');
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {data && data.exceptions.length === 0 && <p className="text-[14px] text-muted">{ta.noExceptions}</p>}
      {data && data.exceptions.length > 0 && (
        <ul className="divide-y divide-line rounded-xl border border-line">
          {data.exceptions.map((x) => {
            const partial = x.endsAt - x.startsAt < 86_400_000 - 3_600_000;
            return (
              <li key={x.id} className="flex items-center gap-3 p-3">
                <div className="flex-1 text-[15px]">
                  <span className="font-bold" dir="ltr">
                    {partial
                      ? `${fmt(x.startsAt)} ${fmtT(x.startsAt)}–${fmtT(x.endsAt)}`
                      : fmt(x.startsAt) === fmt(x.endsAt - 1)
                        ? fmt(x.startsAt)
                        : `${fmt(x.startsAt)} – ${fmt(x.endsAt - 1)}`}
                  </span>
                  {x.note && <span className="text-muted"> · {x.note}</span>}
                </div>
                <button
                  type="button"
                  className="press flex size-10 items-center justify-center rounded-lg text-danger hover:bg-danger/5"
                  aria-label="הסרת החופשה"
                  onClick={() => void remove(x.id)}
                >
                  <Trash2 className="size-4" aria-hidden />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <form onSubmit={add} noValidate className="flex flex-col gap-3 rounded-xl bg-paper p-3 sm:p-4">
        <FormError message={formError} />
        <Toggle checked={v.partial} onChange={(x) => setV({ ...v, partial: x })} label="חלק מהיום בלבד" />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={v.partial ? 'תאריך' : ta.exceptionFrom}>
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
          {v.partial ? (
            <div className="flex items-end gap-2">
              <Field label={ta.from} className="flex-1">
                {({ id }) => (
                  <TimeSelect
                    id={id}
                    className="w-full"
                    value={v.start}
                    onChange={(val) => setV({ ...v, start: val })}
                  />
                )}
              </Field>
              <Field label={ta.to} className="flex-1">
                {({ id }) => (
                  <TimeSelect
                    id={id}
                    className="w-full"
                    allowEndOfDay
                    value={v.end}
                    onChange={(val) => setV({ ...v, end: val })}
                  />
                )}
              </Field>
            </div>
          ) : (
            <Field label={ta.exceptionTo} optional>
              {({ id }) => (
                <Input
                  id={id}
                  type="date"
                  dir="ltr"
                  value={v.toDate}
                  min={v.fromDate}
                  onChange={(e) => setV({ ...v, toDate: e.target.value })}
                />
              )}
            </Field>
          )}
        </div>
        <Field label={ta.exceptionNote} optional>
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
          <Button type="submit" variant="secondary" loading={busy}>
            <Plus className="size-5" aria-hidden />
            {ta.addException}
          </Button>
        </div>
      </form>
    </div>
  );
}
