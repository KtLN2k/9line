import {
  ACCENT_PALETTE,
  accentTheme,
  BRAND_ACCENT,
  DEFAULT_FONT,
  DEFAULT_THEME,
  FONT_KEYS,
  FONTS,
  type FontKey,
  GALLERY_LIMIT,
  HEX_COLOR,
  type LogoStyle,
  type PageDesignInput,
  type PageTheme,
  type PublicBusiness,
} from '@9line/shared';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Eye,
  EyeOff,
  ImagePlus,
  Monitor,
  RefreshCw,
  Smartphone,
  Trash2,
  TriangleAlert,
} from 'lucide-react';
import { type ReactNode, useEffect, useId, useMemo, useState } from 'react';
import { BusinessMark, BusinessView } from '../../components/business/BusinessView';
import { BUSINESS_IMAGE_STYLES, GradientPicker } from '../../components/business/DesignControls';
import {
  type Aspect,
  CropDialog,
  type CropResult,
  IMAGE_ERRORS,
  readImage,
} from '../../components/editor/CropDialog';
import { ScaledPage } from '../../components/editor/ScaledPage';
import { PhoneMockup } from '../../components/landing/PhoneMockup';
import { Button, Dialog, Input, Skeleton } from '../../components/ui';
import { api, fetchPublicBusiness, mediaUrl } from '../../lib/api';
import { loadFont } from '../../lib/fonts';
import { siteOrigin } from '../../lib/native';
import { useToast } from '../../lib/toast';
import { type BusinessBundle, bizPath, type OwnerMedia } from './BusinessContext';
import { prepareImage } from './editors';
import { describeFailure } from './kit';

interface DesignState {
  published: PageDesignInput;
  draft: PageDesignInput | null;
  draftUpdatedAt: number | null;
}

const same = (a: PageDesignInput, b: PageDesignInput) => JSON.stringify(a) === JSON.stringify(b);

type Tab = 'color' | 'logo' | 'font' | 'photos';
const TABS: { key: Tab; label: string }[] = [
  { key: 'color', label: 'צבע' },
  { key: 'logo', label: 'לוגו' },
  { key: 'font', label: 'גופן' },
  { key: 'photos', label: 'תמונות' },
];

/**
 * Page editor: accent colour (with automatic contrast checks), logo, font and photos, with a live
 * preview built from the same components as the public page (desktop window and iPhone). Changes
 * stay in a draft until published. The preview runs in sandbox mode: it can never book.
 */
export function PageDesigner({
  bundle,
  onChanged,
  onPendingChange,
}: {
  bundle: BusinessBundle;
  onChanged: () => void;
  /** Reports whether the design has changes that are not on the live page yet. */
  onPendingChange?: (pending: boolean) => void;
}) {
  const toast = useToast();
  const [state, setState] = useState<DesignState | null>(null);
  const [design, setDesign] = useState<PageDesignInput | null>(null);
  const [base, setBase] = useState<PublicBusiness | null>(null);
  const [tab, setTab] = useState<Tab>('color');
  const [device, setDevice] = useState<'desktop' | 'mobile'>('mobile');
  const [busy, setBusy] = useState<'save' | 'publish' | 'discard' | null>(null);
  const [loadError, setLoadError] = useState(false);
  const tabsId = useId();

  // biome-ignore lint/correctness/useExhaustiveDependencies: load once per business
  useEffect(() => {
    const ctrl = new AbortController();
    api<DesignState>(bizPath(bundle, '/page-design'), { signal: ctrl.signal }).then(
      (s) => {
        setState(s);
        setDesign(s.draft ?? s.published);
      },
      (err) => {
        if ((err as Error).name !== 'AbortError') setLoadError(true);
      },
    );
    fetchPublicBusiness(bundle.business.slug, ctrl.signal).then(
      (r) => {
        if (r.state === 'ok') setBase(r.data);
      },
      () => {},
    );
    return () => ctrl.abort();
  }, [bundle.business.id]);

  const dirty = !!(state && design && !same(design, state.draft ?? state.published));
  const differsFromLive = !!(state && design && !same(design, state.published));
  useEffect(() => {
    if (state) onPendingChange?.(differsFromLive);
  }, [state, differsFromLive, onPendingChange]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  /**
   * A replaced photo gets a new id on the server (the old one is deleted, the new one takes its
   * place and visibility). Swap it in the editor's draft and in the saved baselines, so every
   * other unsaved edit stays and the draft is not marked changed by the swap alone.
   */
  const onReplaced = (oldId: string, newId: string) => {
    const swap = (d: PageDesignInput): PageDesignInput => ({
      ...d,
      gallery: d.gallery.map((id) => (id === oldId ? newId : id)),
    });
    setDesign((d) => (d ? swap(d) : d));
    setState((s) =>
      s ? { ...s, published: swap(s.published), draft: s.draft ? swap(s.draft) : s.draft } : s,
    );
  };

  const gallery = bundle.media.filter((m) => m.kind === 'gallery');
  const preview = useMemo<PublicBusiness | null>(() => {
    if (!design) return null;
    const b = bundle.business;
    const pick = (id: string | null) => {
      const m = id ? bundle.media.find((x) => x.id === id) : undefined;
      return m ? { id: m.id, alt: m.alt } : null;
    };
    const fallback: PublicBusiness = {
      slug: b.slug,
      name: b.name,
      category: b.category as PublicBusiness['category'],
      categoryLabel: null,
      description: b.description,
      timezone: b.timezone,
      address: b.address,
      city: b.city,
      phone: b.phone,
      instagram: b.instagram,
      facebook: b.facebook,
      tiktok: b.tiktok,
      website: b.website,
      isDemo: false,
      whatsapp: b.whatsapp,
      publicEmail: b.publicEmail,
      cancellationPolicy: b.cancellationPolicy,
      cancelWindowMinutes: b.cancelWindowMinutes,
      logo: null,
      cover: null,
      gallery: [],
      staff: [],
      services: [],
      hours: [],
      bookingEnabled: true,
      isPreview: false,
      sandbox: true,
      theme: DEFAULT_THEME,
    };
    return {
      ...(base ?? fallback),
      name: b.name,
      description: b.description,
      // The preview can never book, whatever the page's settings.
      sandbox: true,
      isPreview: false,
      isDemo: false,
      bookingEnabled: true,
      theme: design.theme,
      logo: pick(b.logoMediaId),
      cover: pick(b.coverMediaId),
      gallery: design.gallery
        .map((id) => gallery.find((m) => m.id === id))
        .filter((m): m is OwnerMedia => !!m)
        .map((m) => ({ id: m.id, alt: m.alt, width: m.width, height: m.height })),
    };
  }, [design, base, bundle, gallery]);

  if (loadError) return <p className="text-danger">לא הצלחנו לטעון את עיצוב העמוד. רעננו את הדף ונסו שוב.</p>;
  if (!state || !design || !preview) return <Skeleton className="h-[520px] w-full rounded-2xl" />;

  const setTheme = (patch: Partial<PageTheme>) =>
    setDesign({ ...design, theme: { ...design.theme, ...patch } });

  async function save() {
    if (!design) return;
    setBusy('save');
    try {
      const r = await api<{ draftUpdatedAt: number }>(bizPath(bundle, '/page-design/draft'), {
        method: 'PUT',
        json: design,
      });
      setState((s) => s && { ...s, draft: design, draftUpdatedAt: r.draftUpdatedAt });
      toast('הטיוטה נשמרה. העמוד הציבורי לא השתנה.');
    } catch (err) {
      toast(describeFailure(err).form, 'error');
    } finally {
      setBusy(null);
    }
  }
  async function publish() {
    if (!design) return;
    setBusy('publish');
    try {
      await api(bizPath(bundle, '/page-design/publish'), { method: 'POST', json: design });
      setState({ published: design, draft: null, draftUpdatedAt: null });
      toast('השינויים פורסמו בעמוד');
      onChanged();
    } catch (err) {
      toast(describeFailure(err).form, 'error');
    } finally {
      setBusy(null);
    }
  }
  async function discard() {
    if (!state) return;
    setBusy('discard');
    try {
      if (state.draft) await api(bizPath(bundle, '/page-design/draft'), { method: 'DELETE' });
      setState({ ...state, draft: null, draftUpdatedAt: null });
      setDesign(state.published);
    } catch (err) {
      toast(describeFailure(err).form, 'error');
    } finally {
      setBusy(null);
    }
  }

  const status = dirty
    ? 'יש שינויים שלא נשמרו'
    : state.draft
      ? 'טיוטה שמורה, עדיין לא פורסמה'
      : 'העמוד מעודכן: כל השינויים פורסמו';

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-6 xl:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] xl:items-start">
        {/* Controls */}
        <div className="flex min-w-0 flex-col gap-5">
          <div
            role="tablist"
            aria-label="עיצוב העמוד"
            className="grid grid-cols-4 gap-1 rounded-xl bg-paper p-1"
          >
            {TABS.map((t) => (
              <button
                key={t.key}
                type="button"
                role="tab"
                id={`${tabsId}-${t.key}`}
                aria-selected={tab === t.key}
                aria-controls={`${tabsId}-${t.key}-panel`}
                tabIndex={tab === t.key ? 0 : -1}
                onClick={() => setTab(t.key)}
                onKeyDown={(e) => {
                  const i = TABS.findIndex((x) => x.key === tab);
                  // RTL: the next tab is to the left.
                  const d = e.key === 'ArrowLeft' ? 1 : e.key === 'ArrowRight' ? -1 : 0;
                  if (!d) return;
                  e.preventDefault();
                  const next = TABS[(i + d + TABS.length) % TABS.length];
                  if (next) {
                    setTab(next.key);
                    document.getElementById(`${tabsId}-${next.key}`)?.focus();
                  }
                }}
                className={`press min-h-10 rounded-lg text-[14px] font-bold transition-colors duration-[var(--duration-fast)] ${
                  tab === t.key ? 'bg-white shadow-sm' : 'text-ink/70 hover:text-ink'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div
            role="tabpanel"
            id={`${tabsId}-${tab}-panel`}
            aria-labelledby={`${tabsId}-${tab}`}
            className="fade-in"
            key={tab}
          >
            {tab === 'color' && (
              <ColorPanel
                accent={design.theme.accent}
                gradientEnd={design.theme.gradientEnd ?? null}
                onChange={(accent) => setTheme({ accent })}
                onGradientChange={(gradientEnd) => setTheme({ gradientEnd })}
              />
            )}
            {tab === 'font' && (
              <FontPanel
                name={bundle.business.name}
                font={design.theme.font}
                onChange={(font) => setTheme({ font })}
              />
            )}
            {tab === 'logo' && (
              <LogoPanel
                bundle={bundle}
                business={preview}
                logoStyle={design.theme.logoStyle}
                onStyle={(logoStyle) => setTheme({ logoStyle })}
                onChanged={onChanged}
              />
            )}
            {tab === 'photos' && (
              <PhotosPanel
                bundle={bundle}
                shown={design.gallery}
                onShown={(g) => setDesign({ ...design, gallery: g })}
                onReplaced={onReplaced}
                onChanged={onChanged}
              />
            )}
          </div>
        </div>

        {/* Preview */}
        <div className="flex min-w-0 flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <p className="text-[15px] font-bold">תצוגה מקדימה</p>
            <fieldset className="flex gap-1 rounded-full bg-paper p-1">
              <legend className="sr-only">מכשיר לתצוגה</legend>
              {(
                [
                  ['mobile', 'נייד', Smartphone],
                  ['desktop', 'מחשב', Monitor],
                ] as const
              ).map(([key, label, Icon]) => (
                <label
                  key={key}
                  className="press inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full px-3 text-[13px] font-bold transition-colors has-checked:bg-ink has-checked:text-white has-focus-visible:outline-3 has-focus-visible:outline-accent"
                >
                  <input
                    type="radio"
                    name={`${tabsId}-device`}
                    className="sr-only"
                    checked={device === key}
                    onChange={() => setDevice(key)}
                  />
                  <Icon className="size-4" aria-hidden />
                  {label}
                </label>
              ))}
            </fieldset>
          </div>
          <div className="flex justify-center rounded-2xl bg-paper p-4 sm:p-6">
            {device === 'mobile' ? (
              <PhoneMockup width="min(300px, 78vw)" label="תצוגה מקדימה בטלפון">
                <BusinessView business={preview} embedded headingOffset={2} />
              </PhoneMockup>
            ) : (
              <div className="w-full">
                <ScaledPage address={`${new URL(siteOrigin()).host}/b/${bundle.business.slug}`} height={600}>
                  <BusinessView business={preview} embedded headingOffset={2} />
                </ScaledPage>
              </div>
            )}
          </div>
          <p className="text-[13px] text-muted">
            התצוגה משתמשת באותם רכיבים כמו העמוד הציבורי. אפשר ללחוץ ולנסות, תורים לא נקבעים מכאן.
          </p>
        </div>
      </div>

      {/* Draft / publish bar */}
      <div className="sticky-above-nav sticky z-10 flex flex-col gap-3 rounded-2xl border border-line bg-white/95 px-4 py-3 shadow-[0_12px_32px_-18px_rgb(21_25_54/0.45)] backdrop-blur sm:flex-row sm:items-center sm:justify-between">
        <p className="flex items-center gap-2 text-[14px] font-medium" aria-live="polite">
          <span
            aria-hidden
            className={`size-2.5 rounded-full ${dirty ? 'bg-warning' : state.draft ? 'bg-accent' : 'bg-success'}`}
          />
          {status}
        </p>
        <div className="flex flex-wrap gap-2">
          {(state.draft || dirty) && (
            <Button variant="ghost" size="sm" onClick={() => void discard()} loading={busy === 'discard'}>
              ביטול השינויים
            </Button>
          )}
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void save()}
            disabled={!dirty}
            loading={busy === 'save'}
          >
            שמירת טיוטה
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => void publish()}
            disabled={!differsFromLive}
            loading={busy === 'publish'}
          >
            פרסום השינויים
          </Button>
        </div>
      </div>
    </div>
  );
}

// ───────────── Colour ─────────────

function Ratio({ ok, children }: { ok: boolean; children: ReactNode }) {
  return (
    <li className="flex items-start gap-2">
      {ok ? (
        <Check className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
      ) : (
        <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
      )}
      <span>{children}</span>
    </li>
  );
}

function ColorPanel({
  accent,
  gradientEnd,
  onChange,
  onGradientChange,
}: {
  accent: string | null;
  gradientEnd: string | null;
  onChange: (hex: string | null) => void;
  onGradientChange: (hex: string | null) => void;
}) {
  const current = accent ?? BRAND_ACCENT;
  const [hex, setHex] = useState(current);
  useEffect(() => setHex(current), [current]);
  const t = accentTheme(current);
  const name = useId();
  const hexId = useId();
  return (
    <div className="flex flex-col gap-5">
      <fieldset>
        <legend className="mb-1 text-[15px] font-bold">צבע מוביל</legend>
        <p className="mb-3 text-[13px] text-muted">
          משמש לכפתורים, לבחירת שירות, ליום ולשעה שנבחרו, לאייקונים ולהדגשות בעמוד העסקי.
        </p>
        <div className="grid grid-cols-6 gap-2">
          {ACCENT_PALETTE.map((p) => (
            <label key={p.hex} className="group relative cursor-pointer" title={p.name}>
              <input
                type="radio"
                name={name}
                className="peer sr-only"
                checked={current === p.hex}
                onChange={() => onChange(p.hex === BRAND_ACCENT ? null : p.hex)}
              />
              <span className="sr-only">{p.name}</span>
              <span
                aria-hidden
                className="flex aspect-square w-full items-center justify-center rounded-full ring-offset-2 transition-shadow peer-checked:ring-3 peer-checked:ring-ink peer-focus-visible:outline-3 peer-focus-visible:outline-offset-4 peer-focus-visible:outline-accent"
                style={{ background: p.hex }}
              >
                {current === p.hex && (
                  <Check className="size-4" style={{ color: accentTheme(p.hex).onAccent }} />
                )}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-[14px] font-bold">
          צבע אחר
          <input
            type="color"
            value={current}
            onChange={(e) => onChange(e.target.value.toLowerCase())}
            className="h-11 w-16 cursor-pointer rounded-lg border border-line bg-white p-1"
          />
        </label>
        <label htmlFor={hexId} className="flex flex-col gap-1 text-[14px] font-bold">
          קוד צבע
          <Input
            id={hexId}
            dir="ltr"
            value={hex}
            maxLength={7}
            onChange={(e) => {
              const v = e.target.value.trim().toLowerCase();
              setHex(v);
              if (HEX_COLOR.test(v)) onChange(v === BRAND_ACCENT ? null : v);
            }}
            aria-invalid={!HEX_COLOR.test(hex)}
            className="!w-28 font-mono"
          />
        </label>
        {accent && (
          <Button variant="ghost" size="sm" onClick={() => onChange(null)}>
            חזרה לאינדיגו של 9line
          </Button>
        )}
      </div>
      <GradientPicker accent={current} end={gradientEnd} onChange={onGradientChange} />
      <div className="rounded-xl border border-line p-4">
        <p className="mb-3 text-[14px] font-bold">בדיקת קריאות אוטומטית</p>
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <span
            className="inline-flex min-h-10 items-center rounded-[var(--radius-control)] px-4 text-[15px] font-bold"
            style={{ background: t.accent, color: t.onAccent }}
          >
            קביעת תור
          </span>
          <span
            className="inline-flex items-center gap-1.5 text-[15px] font-bold"
            style={{ color: t.accentInk }}
          >
            <Check className="size-5" aria-hidden />
            טקסט מודגש
          </span>
        </div>
        <ul className="flex flex-col gap-1.5 text-[13px]">
          <Ratio ok={t.textContrast >= 4.5}>
            טקסט על כפתור: {t.textContrast.toFixed(1)}:1 ({t.onAccent === '#ffffff' ? 'טקסט לבן' : 'טקסט כהה'}
            , נדרש 4.5:1)
          </Ratio>
          <Ratio ok={!t.adjusted}>
            אייקונים וטקסט על רקע לבן: {t.surfaceContrast.toFixed(1)}:1
            {t.adjusted
              ? ' — הצבע בהיר מדי לטקסט, לכן נשתמש בגוון כהה יותר שלו (4.5:1 לפחות).'
              : ' (נדרש 4.5:1)'}
          </Ratio>
        </ul>
      </div>
    </div>
  );
}

// ───────────── Font ─────────────

function FontPanel({
  name,
  font,
  onChange,
}: {
  name: string;
  font: FontKey | null;
  onChange: (f: FontKey | null) => void;
}) {
  const group = useId();
  useEffect(() => {
    for (const k of FONT_KEYS) void loadFont(k);
  }, []);
  const current = font ?? DEFAULT_FONT;
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-[15px] font-bold">גופן לעמוד</legend>
      {FONT_KEYS.map((k) => (
        <label
          key={k}
          className="press flex cursor-pointer items-center gap-3 rounded-xl border border-line p-3 transition-colors hover:border-ink/40 has-checked:border-ink has-checked:bg-paper has-focus-visible:outline-3 has-focus-visible:outline-accent"
        >
          <input
            type="radio"
            name={group}
            className="sr-only"
            checked={current === k}
            onChange={() => onChange(k === DEFAULT_FONT ? null : k)}
          />
          <span className="min-w-0 flex-1">
            <span
              className="block truncate text-[1.375rem] leading-tight font-extrabold"
              style={{ fontFamily: `${FONTS[k].family}, sans-serif` }}
            >
              {name}
            </span>
            <span className="mt-0.5 block text-[13px] text-muted">
              <bdi dir="ltr">{FONTS[k].label}</bdi> · {FONTS[k].style}
              {k === DEFAULT_FONT && ' · ברירת המחדל'}
            </span>
          </span>
          {current === k && <Check className="size-5 shrink-0" aria-hidden />}
        </label>
      ))}
    </fieldset>
  );
}

// ───────────── Uploads ─────────────

interface PendingCrop {
  image: ImageBitmap;
  title: string;
  aspects: Aspect[];
  round?: boolean;
  maxSide: number;
  upload: (r: CropResult) => Promise<void>;
}

function useUploader(bundle: BusinessBundle, onChanged: () => void) {
  const toast = useToast();
  const [pending, setPending] = useState<PendingCrop | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function choose(
    file: File | undefined,
    crop: Omit<PendingCrop, 'image' | 'upload'>,
    query: Record<string, string>,
    after?: (id: string) => void,
  ) {
    if (!file) return;
    setError(null);
    try {
      const image = await readImage(file);
      setPending({
        ...crop,
        image,
        upload: async ({ blob, width, height }) => {
          const saved = await api<{ id: string }>(
            bizPath(
              bundle,
              `/media?${new URLSearchParams({ ...query, w: String(width), h: String(height) })}`,
            ),
            {
              method: 'POST',
              body: blob,
              contentType: blob.type,
            },
          );
          after?.(saved.id);
          toast('התמונה נשמרה');
          onChanged();
        },
      });
    } catch (err) {
      setError(IMAGE_ERRORS[(err as Error).message] ?? describeFailure(err).form);
    }
  }
  const dialog = (
    <CropDialog
      image={pending?.image ?? null}
      title={pending?.title ?? ''}
      aspects={pending?.aspects ?? [{ label: 'מקורי', value: null }]}
      round={pending?.round}
      maxSide={pending?.maxSide ?? 1400}
      onCancel={() => {
        pending?.image.close();
        setPending(null);
      }}
      onDone={async (r) => {
        if (!pending) return;
        try {
          await pending.upload(r);
          pending.image.close();
          setPending(null);
        } catch (err) {
          throw new Error(describeFailure(err).form);
        }
      }}
    />
  );
  return { choose, dialog, error };
}

function FileButton({
  label,
  onFile,
  onFiles,
  multiple = false,
  variant = 'secondary',
}: {
  label: string;
  onFile: (f: File | undefined) => void;
  /** With `multiple`: called instead of onFile when more than one photo is chosen. */
  onFiles?: (files: File[]) => void;
  multiple?: boolean;
  variant?: 'secondary' | 'ghost';
}) {
  return (
    <label
      className={`press inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-[var(--radius-control)] px-3.5 text-[14px] font-bold has-focus-visible:outline-3 has-focus-visible:outline-accent ${
        variant === 'secondary' ? 'border border-ink/15 bg-white hover:border-ink/40' : 'hover:bg-ink/5'
      }`}
    >
      <ImagePlus className="size-4" aria-hidden />
      {label}
      <input
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="sr-only"
        multiple={multiple}
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          if (files.length > 1 && onFiles) onFiles(files);
          else onFile(files[0]);
          e.target.value = '';
        }}
      />
    </label>
  );
}

async function removeMedia(bundle: BusinessBundle, id: string) {
  await api(bizPath(bundle, `/media/${id}`), { method: 'DELETE' });
}

// ───────────── Logo ─────────────

function LogoPanel({
  bundle,
  business,
  logoStyle,
  onStyle,
  onChanged,
}: {
  bundle: BusinessBundle;
  business: PublicBusiness;
  logoStyle: LogoStyle;
  onStyle: (s: LogoStyle) => void;
  onChanged: () => void;
}) {
  const toast = useToast();
  const { choose, dialog, error } = useUploader(bundle, onChanged);
  const group = useId();
  const logo = bundle.media.find((m) => m.id === bundle.business.logoMediaId) ?? null;
  const aspects: Aspect[] =
    logoStyle === 'auto'
      ? [
          { label: 'מקורי', value: null },
          { label: 'ריבוע', value: 1 },
          { label: '3:1', value: 3 },
        ]
      : logoStyle === 'round'
        ? [{ label: 'עגול', value: 1 }]
        : [
            { label: '3:1', value: 3 },
            { label: '4:1', value: 4 },
            { label: '2:1', value: 2 },
            { label: 'מקורי', value: null },
          ];
  return (
    <div className="flex flex-col gap-5">
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-[15px] font-bold">תמונת פרופיל או לוגו</legend>
        {BUSINESS_IMAGE_STYLES.map((s) => (
          <label
            key={s.key}
            className="press flex cursor-pointer items-center gap-3 rounded-xl border border-line p-3 transition-colors hover:border-ink/40 has-checked:border-ink has-checked:bg-paper has-focus-visible:outline-3 has-focus-visible:outline-accent"
          >
            <input
              type="radio"
              name={group}
              className="sr-only"
              checked={logoStyle === s.key}
              onChange={() => onStyle(s.key)}
            />
            <span className="flex h-12 w-28 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white px-2 ring-1 ring-line">
              <span className="origin-center scale-[0.72]">
                <BusinessMark
                  business={{ ...business, theme: { ...business.theme, logoStyle: s.key } }}
                  small
                />
              </span>
            </span>
            <span className="min-w-0">
              <span className="block font-bold">{s.label}</span>
              <span className="block text-[13px] text-muted">{s.hint}</span>
            </span>
          </label>
        ))}
      </fieldset>
      {logoStyle !== 'text' && (
        <div className="flex flex-col gap-3 rounded-xl border border-line p-4">
          <p className="text-[14px] font-bold">התמונה של העסק</p>
          {logo ? (
            <div
              className={`flex items-center justify-center bg-[repeating-conic-gradient(#eee_0_25%,#fff_0_50%)] bg-[length:14px_14px] ${logoStyle === 'round' ? 'size-24 self-start rounded-full' : 'h-20 rounded-lg'}`}
            >
              <img
                src={mediaUrl(logo.id)}
                alt={logo.alt}
                className={
                  logoStyle === 'round'
                    ? 'size-full rounded-full object-cover'
                    : 'max-h-16 max-w-[90%] object-contain'
                }
              />
            </div>
          ) : (
            <p className="text-[13px] text-muted">עוד לא הועלה לוגו. עד שיועלה, יוצג שם העסק.</p>
          )}
          <div className="flex flex-wrap gap-2">
            <FileButton
              label={logo ? 'החלפת הלוגו' : 'העלאת לוגו'}
              onFile={(f) =>
                void choose(
                  f,
                  {
                    title:
                      logoStyle === 'round'
                        ? 'חיתוך לוגו עגול'
                        : logoStyle === 'auto'
                          ? 'חיתוך תמונת העסק'
                          : 'חיתוך לוגו אופקי',
                    aspects,
                    round: logoStyle === 'round',
                    maxSide: logoStyle === 'round' ? 512 : 1200,
                  },
                  { kind: 'logo', alt: `הלוגו של ${bundle.business.name}` },
                )
              }
            />
            {logo && (
              <Button
                variant="ghost"
                size="sm"
                onClick={async () => {
                  try {
                    await removeMedia(bundle, logo.id);
                    onChanged();
                  } catch (err) {
                    toast(describeFailure(err).form, 'error');
                  }
                }}
              >
                <Trash2 className="size-4" aria-hidden />
                הסרה
              </Button>
            )}
          </div>
          <p className="text-[12px] text-muted">
            PNG שקוף נשמר עם השקיפות. התמונה מתעדכנת בעמוד מיד בהעלאה או בהחלפה.
          </p>
          {error && (
            <p role="alert" className="text-[13px] font-medium text-danger">
              {error}
            </p>
          )}
        </div>
      )}
      {dialog}
    </div>
  );
}

// ───────────── Photos ─────────────

function PhotosPanel({
  bundle,
  shown,
  onShown,
  onReplaced,
  onChanged,
}: {
  bundle: BusinessBundle;
  shown: string[];
  onShown: (ids: string[]) => void;
  onReplaced: (oldId: string, newId: string) => void;
  onChanged: () => void;
}) {
  const toast = useToast();
  const { choose, dialog, error } = useUploader(bundle, onChanged);
  const [confirmDelete, setConfirmDelete] = useState<OwnerMedia | null>(null);
  const cover = bundle.media.find((m) => m.id === bundle.business.coverMediaId) ?? null;
  const all = bundle.media.filter((m) => m.kind === 'gallery');
  const ordered = [
    ...shown.map((id) => all.find((m) => m.id === id)).filter((m): m is OwnerMedia => !!m),
    ...all.filter((m) => !shown.includes(m.id)),
  ];
  const full = shown.length >= GALLERY_LIMIT;
  const canUpload = all.length < GALLERY_LIMIT;
  const [bulk, setBulk] = useState<{ done: number; total: number } | null>(null);
  const [bulkError, setBulkError] = useState<string | null>(null);
  /** Several photos at once: no cropping, each keeps its own proportions (cropping stays per photo). */
  async function addMany(files: File[]) {
    const room = GALLERY_LIMIT - all.length;
    const pick = files.slice(0, room);
    setBulkError(null);
    setBulk({ done: 0, total: pick.length });
    let added = 0;
    let failed = 0;
    for (const [i, file] of pick.entries()) {
      try {
        const { blob, w, h } = await prepareImage(file, 'gallery');
        const qs = new URLSearchParams({
          kind: 'gallery',
          alt: `עבודה של ${bundle.business.name} · תמונה ${all.length + i + 1}`,
          shown: '0',
          w: String(w),
          h: String(h),
        });
        await api(bizPath(bundle, `/media?${qs}`), { method: 'POST', body: blob, contentType: blob.type });
        added++;
      } catch {
        failed++;
      }
      setBulk({ done: i + 1, total: pick.length });
    }
    setBulk(null);
    if (added > 0) {
      toast(added === 1 ? 'התמונה נשמרה' : `${added} תמונות נשמרו`);
      onChanged();
    }
    const skipped = files.length - pick.length;
    if (failed > 0 || skipped > 0)
      setBulkError(
        [
          failed > 0 ? `${failed} תמונות לא עלו (רק JPG, PNG או WebP).` : '',
          skipped > 0 ? `יש מקום ל־${GALLERY_LIMIT} תמונות, ולכן ${skipped} לא נוספו.` : '',
        ]
          .filter(Boolean)
          .join(' '),
      );
  }
  const galleryCrop = {
    title: 'חיתוך תמונה לגלריה',
    aspects: [
      { label: '4:3', value: 4 / 3 },
      { label: '16:9', value: 16 / 9 },
      { label: '1:1', value: 1 },
      { label: 'מקורי', value: null },
    ],
    maxSide: 1600,
  };
  const move = (id: string, d: -1 | 1) => {
    const i = shown.indexOf(id);
    const j = i + d;
    if (i < 0 || j < 0 || j >= shown.length) return;
    const next = [...shown];
    [next[i], next[j]] = [next[j] as string, next[i] as string];
    onShown(next);
  };

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-2">
        <h3 className="text-[15px] font-bold">תמונת שער</h3>
        <p className="text-[13px] text-muted">
          התמונה הגדולה בראש העמוד. נפרדת מהגלריה, ומתעדכנת בעמוד מיד עם השמירה.
        </p>
        {cover ? (
          <img
            src={mediaUrl(cover.id)}
            alt={cover.alt}
            className="aspect-[3/1] w-full rounded-xl object-cover"
          />
        ) : (
          <div className="flex aspect-[3/1] w-full items-center justify-center rounded-xl border border-dashed border-field/60 bg-paper text-[13px] text-muted">
            עוד אין תמונת שער
          </div>
        )}
        <div className="flex gap-2">
          <FileButton
            label={cover ? 'החלפה' : 'העלאת תמונת שער'}
            onFile={(f) =>
              void choose(
                f,
                {
                  title: 'חיתוך תמונת שער',
                  aspects: [
                    { label: '3:1', value: 3 },
                    { label: '2:1', value: 2 },
                    { label: '16:9', value: 16 / 9 },
                  ],
                  maxSide: 1800,
                },
                { kind: 'cover', alt: `תמונת שער של ${bundle.business.name}` },
              )
            }
          />
          {cover && (
            <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(cover)}>
              <Trash2 className="size-4" aria-hidden />
              הסרה
            </Button>
          )}
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <h3 className="flex items-baseline justify-between text-[15px] font-bold">
          גלריה
          <span className="text-[13px] font-medium text-muted">
            {shown.length}/{GALLERY_LIMIT} מוצגות
          </span>
        </h3>
        <p className="text-[13px] text-muted">
          עד {GALLERY_LIMIT} תמונות בעמוד. הסדר והבחירה נשמרים בטיוטה ומתפרסמים יחד עם שאר השינויים.
        </p>
        {all.length > GALLERY_LIMIT && (
          <p className="rounded-lg bg-paper p-3 text-[13px]">
            יש לכם {all.length} תמונות. כולן נשמרות; בחרו עד {GALLERY_LIMIT} שיוצגו בעמוד.
          </p>
        )}
        <ul className="flex flex-col gap-2">
          {ordered.map((m) => {
            const isShown = shown.includes(m.id);
            const pos = shown.indexOf(m.id);
            return (
              <li
                key={m.id}
                className={`flex items-center gap-3 rounded-xl border p-2 transition-colors ${isShown ? 'border-line bg-white' : 'border-dashed border-line bg-paper'}`}
              >
                <img
                  src={mediaUrl(m.id)}
                  alt=""
                  className={`h-14 w-20 shrink-0 rounded-lg object-cover ${isShown ? '' : 'opacity-50'}`}
                />
                <span className="min-w-0 flex-1 text-[13px]">
                  <span className="block truncate font-bold">{m.alt}</span>
                  <span className="text-muted">{isShown ? `מוצגת · מקום ${pos + 1}` : 'מוסתרת'}</span>
                </span>
                {isShown && (
                  <span className="flex">
                    <button
                      type="button"
                      onClick={() => move(m.id, -1)}
                      disabled={pos === 0}
                      aria-label={`הקדמה: ${m.alt}`}
                      className="press flex size-9 items-center justify-center rounded-full hover:bg-ink/5 disabled:opacity-30"
                    >
                      <ArrowUp className="size-4" aria-hidden />
                    </button>
                    <button
                      type="button"
                      onClick={() => move(m.id, 1)}
                      disabled={pos === shown.length - 1}
                      aria-label={`הזזה אחורה: ${m.alt}`}
                      className="press flex size-9 items-center justify-center rounded-full hover:bg-ink/5 disabled:opacity-30"
                    >
                      <ArrowDown className="size-4" aria-hidden />
                    </button>
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => onShown(isShown ? shown.filter((x) => x !== m.id) : [...shown, m.id])}
                  disabled={!isShown && full}
                  aria-pressed={isShown}
                  aria-label={`${isShown ? 'הסתרה מהעמוד' : 'הצגה בעמוד'}: ${m.alt}`}
                  title={!isShown && full ? `כבר מוצגות ${GALLERY_LIMIT} תמונות` : undefined}
                  className="press flex size-9 items-center justify-center rounded-full hover:bg-ink/5 disabled:opacity-30"
                >
                  {isShown ? (
                    <Eye className="size-4" aria-hidden />
                  ) : (
                    <EyeOff className="size-4" aria-hidden />
                  )}
                </button>
                <label
                  className="press flex size-9 cursor-pointer items-center justify-center rounded-full hover:bg-ink/5 has-focus-visible:outline-3 has-focus-visible:outline-accent"
                  title="החלפת התמונה"
                >
                  <RefreshCw className="size-4" aria-hidden />
                  <span className="sr-only">החלפת התמונה: {m.alt}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="sr-only"
                    onChange={(e) => {
                      void choose(
                        e.target.files?.[0],
                        galleryCrop,
                        { kind: 'gallery', alt: m.alt, replace: m.id },
                        (newId) => onReplaced(m.id, newId),
                      );
                      e.target.value = '';
                    }}
                  />
                </label>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(m)}
                  aria-label={`מחיקה: ${m.alt}`}
                  className="press flex size-9 items-center justify-center rounded-full text-danger hover:bg-danger/10"
                >
                  <Trash2 className="size-4" aria-hidden />
                </button>
              </li>
            );
          })}
        </ul>
        {canUpload ? (
          <div>
            <FileButton
              label={
                bulk ? `מעלים ${Math.min(bulk.done + 1, bulk.total)} מתוך ${bulk.total}…` : 'הוספת תמונות'
              }
              multiple={GALLERY_LIMIT - all.length > 1}
              onFiles={(files) => void addMany(files)}
              onFile={(f) =>
                void choose(f, galleryCrop, {
                  kind: 'gallery',
                  alt: `עבודה של ${bundle.business.name} · תמונה ${all.length + 1}`,
                  shown: '0',
                })
              }
            />
            <p className="mt-1 text-[12px] text-muted">
              אפשר לבחור כמה תמונות בבת אחת. תמונה אחת נפתחת לחיתוך; כמה תמונות עולות כמו שהן. תמונה חדשה
              נכנסת מוסתרת: הציגו אותה בעין ופרסמו, כדי שתופיע בעמוד.
            </p>
          </div>
        ) : (
          <p className="text-[13px] text-muted">
            הגעתם למספר התמונות המרבי. אפשר להחליף או למחוק תמונה קיימת.
          </p>
        )}
        {(error ?? bulkError) && (
          <p role="alert" className="text-[13px] font-medium text-danger">
            {error ?? bulkError}
          </p>
        )}
      </section>
      {dialog}
      <Dialog
        open={!!confirmDelete}
        onClose={() => setConfirmDelete(null)}
        title="למחוק את התמונה?"
        variant="modal"
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmDelete(null)}>
              ביטול
            </Button>
            <Button
              variant="danger"
              onClick={async () => {
                const m = confirmDelete;
                if (!m) return;
                try {
                  await removeMedia(bundle, m.id);
                  onShown(shown.filter((x) => x !== m.id));
                  setConfirmDelete(null);
                  onChanged();
                } catch (err) {
                  toast(describeFailure(err).form, 'error');
                }
              }}
            >
              מחיקה
            </Button>
          </>
        }
      >
        <p className="text-[15px]">
          התמונה תימחק לצמיתות ותוסר מהעמוד ומהשירותים שמשתמשים בה. אפשר במקום זאת להסתיר אותה.
        </p>
      </Dialog>
    </div>
  );
}
