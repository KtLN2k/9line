import {
  ACCENT_PALETTE,
  accentTheme,
  BRAND_ACCENT,
  GALLERY_LIMIT,
  HEX_COLOR,
  type PageTheme,
  themeCssVars,
} from '@9line/shared';
import { he } from '@9line/shared/i18n';
import { Check, ImageIcon, Images, Palette, UserRound } from 'lucide-react';
import { type CSSProperties, useId, useState } from 'react';
import { Link } from 'react-router';
import { ProfileAvatar } from '../../components/business/BusinessView';
import { BUSINESS_IMAGE_STYLES, GradientPicker } from '../../components/business/DesignControls';
import { Field, FormError, Input, Select } from '../../components/ui';
import { mediaUrl } from '../../lib/api';
import type { BusinessBundle } from '../app/BusinessContext';
import { MEDIA_NOTE, MediaPart } from '../app/editors';
import { describeFailure } from '../app/kit';
import { Fold, NextButton, WizardBar } from './WizardKit';

type Section = 'colors' | 'logo' | 'cover' | 'gallery';

/**
 * Step 4: a live preview of the page on top, and the choices folded into four sections that
 * open one at a time (colours first), so the step fits a phone screen instead of a long scroll.
 */
export function DesignStep({
  bundle,
  reload,
  onBack,
  onNext,
}: {
  bundle: BusinessBundle;
  reload: () => void;
  onBack: () => void;
  onNext: (theme?: Pick<PageTheme, 'accent' | 'gradientEnd' | 'logoStyle'>) => Promise<void>;
}) {
  const initial = bundle.business.pageAccent ?? BRAND_ACCENT;
  const [color, setColor] = useState(initial);
  const [hex, setHex] = useState(initial);
  const [gradientEnd, setGradientEnd] = useState(bundle.business.pageTheme?.gradientEnd ?? null);
  const [logoStyle, setLogoStyle] = useState(bundle.business.pageTheme?.logoStyle ?? 'auto');
  const [open, setOpen] = useState<Section | null>('colors');
  const picture = bundle.media.find((media) => media.id === bundle.business.logoMediaId) ?? null;
  const cover = bundle.media.find((media) => media.id === bundle.business.coverMediaId) ?? null;
  const galleryCount = bundle.media.filter((media) => media.kind === 'gallery').length;
  const [busy, setBusy] = useState<'save' | 'skip' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const draft = bundle.business.status === 'draft';
  const name = useId();
  const inputHint = useId();
  const hexId = useId();
  const theme = accentTheme(color);
  const valid = HEX_COLOR.test(hex);
  const preset = ACCENT_PALETTE.find((option) => option.hex === hex);
  const fold = (section: Section) => ({
    open: open === section,
    onToggle: () => setOpen((current) => (current === section ? null : section)),
  });

  function choose(value: string) {
    setColor(value);
    setHex(value);
  }

  async function continueStep(action: 'save' | 'skip') {
    setBusy(action);
    setError(null);
    try {
      await onNext(
        draft ? { accent: color === BRAND_ACCENT ? null : color, gradientEnd, logoStyle } : undefined,
      );
    } catch (err) {
      setError(describeFailure(err).form);
    } finally {
      setBusy(null);
    }
  }

  const thumb = (id: string, round = false) => (
    <img
      src={mediaUrl(id)}
      alt=""
      loading="lazy"
      decoding="async"
      className={`size-6 shrink-0 object-cover ${round ? 'rounded-full' : 'rounded-md'}`}
    />
  );

  return (
    <div className="flex flex-col gap-5">
      <FormError message={error} />
      <div
        className="design-preview business-design-preview @container"
        style={
          {
            ...themeCssVars({ accent: color, gradientEnd, font: null }),
            '--preview-surface': `var(--biz-profile-surface, ${theme.accentSoft})`,
          } as CSSProperties
        }
      >
        <p className="design-preview-tag">תצוגה מקדימה</p>
        <div className="design-preview-cover" aria-hidden>
          {cover && <img src={mediaUrl(cover.id)} alt="" decoding="async" />}
        </div>
        <div className="design-preview-body">
          <ProfileAvatar image={picture} style={logoStyle} name={bundle.business.name} />
          <span className="min-w-0 text-center wrap-anywhere font-extrabold text-ink">
            {bundle.business.name}
          </span>
          <span
            className="rounded-full px-4 py-2 text-sm font-bold"
            style={{ background: theme.accent, color: theme.onAccent }}
          >
            קביעת תור
          </span>
        </div>
      </div>

      <div className="fold-list">
        <Fold
          {...fold('colors')}
          icon={<Palette className="size-5" />}
          title="צבעי העמוד"
          summary={
            <>
              <span
                aria-hidden
                className="size-4 shrink-0 rounded-full border border-ink/10"
                style={{
                  background: gradientEnd ? `linear-gradient(125deg, ${color}, ${gradientEnd})` : color,
                }}
              />
              {preset?.name ?? 'צבע מותאם'}
              {gradientEnd ? ' · עם גרדיאנט' : ''}
            </>
          }
        >
          {draft ? (
            <fieldset disabled={busy !== null} className="min-w-0">
              <legend className="mb-3 text-[14px] text-muted">
                בחרו צבע מוביל. צבעי ההדגשה והטקסט מתאימים את עצמם לקריאות.
              </legend>
              <div className="swatch-grid">
                {ACCENT_PALETTE.map(({ hex: option, name: label }) => {
                  const swatch = accentTheme(option);
                  return (
                    <label key={option} className="swatch">
                      <input
                        type="radio"
                        className="peer sr-only"
                        name={name}
                        checked={hex === option}
                        onChange={() => choose(option)}
                      />
                      <span
                        aria-hidden
                        className="swatch-dot"
                        style={{ background: swatch.accent, color: swatch.onAccent }}
                      >
                        {hex === option && <Check className="size-4" strokeWidth={3} />}
                      </span>
                      <span className="swatch-name">{label}</span>
                    </label>
                  );
                })}
              </div>
              <div className="mt-4 flex flex-wrap items-end gap-3">
                <label className="grid gap-1 text-sm font-bold">
                  בחירת צבע חופשי
                  <input
                    type="color"
                    value={color}
                    onChange={(event) => choose(event.target.value)}
                    className="h-11 w-16 cursor-pointer rounded-lg border border-line bg-white p-1"
                  />
                </label>
                <label htmlFor={hexId} className="grid gap-1 text-sm font-bold">
                  קוד צבע
                  <Input
                    id={hexId}
                    dir="ltr"
                    aria-invalid={!valid}
                    aria-describedby={valid ? undefined : inputHint}
                    maxLength={7}
                    value={hex}
                    onChange={(event) => {
                      const value = event.target.value.trim().toLowerCase();
                      setHex(value);
                      if (HEX_COLOR.test(value)) setColor(value);
                    }}
                    className="!w-28 font-mono"
                  />
                </label>
                {!valid && (
                  <p id={inputHint} className="text-sm font-semibold text-danger">
                    הזינו קוד בצורת #123ABC.
                  </p>
                )}
              </div>
              <div className="mt-4">
                <GradientPicker accent={color} end={gradientEnd} onChange={setGradientEnd} />
              </div>
            </fieldset>
          ) : (
            <Link to="/app/page" className="font-bold text-accent-ink underline underline-offset-4">
              שינוי צבע בעורך העמוד העסקי
            </Link>
          )}
        </Fold>

        <Fold
          {...fold('logo')}
          icon={<UserRound className="size-5" />}
          title="תמונת פרופיל או לוגו"
          summary={
            picture ? (
              <>
                {thumb(picture.id, true)}
                נבחרה תמונה
              </>
            ) : (
              'עדיין אין. בינתיים תוצג האות הראשונה'
            )
          }
        >
          <div className="flex flex-col gap-4">
            <MediaPart bundle={bundle} onChanged={reload} part="logo" heading={false} />
            {draft && (
              <Field
                label="תצוגת תמונת הפרופיל או הלוגו"
                hint="אפשר לבחור צורת תצוגה אחרת בכל שלב מעורך העמוד."
              >
                {({ id, describedBy }) => (
                  <Select
                    id={id}
                    aria-describedby={describedBy}
                    value={logoStyle}
                    onChange={(event) => {
                      const choice = BUSINESS_IMAGE_STYLES.find(
                        (option) => option.key === event.target.value,
                      );
                      if (choice) setLogoStyle(choice.key);
                    }}
                  >
                    {BUSINESS_IMAGE_STYLES.map((option) => (
                      <option key={option.key} value={option.key}>
                        {option.label}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
            )}
          </div>
        </Fold>

        <Fold
          {...fold('cover')}
          icon={<ImageIcon className="size-5" />}
          title="תמונת שער"
          summary={
            cover ? (
              <>
                {thumb(cover.id)}
                נבחרה תמונה
              </>
            ) : (
              'לא חובה. התמונה הרחבה בראש העמוד'
            )
          }
        >
          <MediaPart bundle={bundle} onChanged={reload} part="cover" heading={false} />
        </Fold>

        <Fold
          {...fold('gallery')}
          icon={<Images className="size-5" />}
          title="גלריה"
          summary={
            galleryCount
              ? `${galleryCount} מתוך ${GALLERY_LIMIT} תמונות`
              : `עד ${GALLERY_LIMIT} תמונות של העבודות שלכם`
          }
        >
          <MediaPart bundle={bundle} onChanged={reload} part="gallery" heading={false} />
        </Fold>
      </div>

      <p className="text-center text-[13px] text-muted">{MEDIA_NOTE}</p>
      <div className="flex justify-center">
        <button
          type="button"
          className="wizard-skip press"
          disabled={!valid || busy !== null}
          onClick={() => void continueStep('skip')}
        >
          דילוג — אוסיף תמונות אחר כך
        </button>
      </div>

      <WizardBar onBack={onBack}>
        <NextButton
          disabled={!valid || busy !== null}
          loading={busy === 'save'}
          onClick={() => void continueStep('save')}
        >
          {he.onboarding.saveAndContinue}
        </NextButton>
      </WizardBar>
    </div>
  );
}
