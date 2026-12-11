import { ACCENT_PALETTE, accentTheme, BRAND_ACCENT, HEX_COLOR } from '@9line/shared';
import { he } from '@9line/shared/i18n';
import { Check, Palette } from 'lucide-react';
import { useId, useState } from 'react';
import { Link } from 'react-router';
import { Button, FormError } from '../../components/ui';
import type { BusinessBundle } from '../app/BusinessContext';
import { MediaManager } from '../app/editors';
import { describeFailure } from '../app/kit';

export function DesignStep({
  bundle,
  reload,
  onNext,
}: {
  bundle: BusinessBundle;
  reload: () => void;
  onNext: (accent?: string | null) => Promise<void>;
}) {
  const initial = bundle.business.pageAccent ?? BRAND_ACCENT;
  const [color, setColor] = useState(initial);
  const [hex, setHex] = useState(initial);
  const [busy, setBusy] = useState<'save' | 'skip' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const draft = bundle.business.status === 'draft';
  const name = useId();
  const inputHint = useId();
  const theme = accentTheme(color);
  const valid = HEX_COLOR.test(hex);

  function choose(value: string) {
    setColor(value);
    setHex(value);
  }

  async function continueStep(action: 'save' | 'skip') {
    setBusy(action);
    setError(null);
    try {
      await onNext(draft ? (color === BRAND_ACCENT ? null : color) : undefined);
    } catch (err) {
      setError(describeFailure(err).form);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <p className="-mt-3 text-[15px] text-muted">{he.onboarding.intro.design}</p>
      <FormError message={error} />
      <div className="rounded-2xl border border-line bg-paper p-4 sm:p-5">
        <div className="mb-4 flex items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white text-accent-ink">
            <Palette className="size-5" aria-hidden />
          </span>
          <div>
            <h2 className="text-lg font-extrabold">פלטת הצבעים של העמוד</h2>
            <p className="text-sm text-muted">בחרו צבע מוביל. צבעי ההדגשה והטקסט מתאימים את עצמם לקריאות.</p>
          </div>
        </div>
        {draft ? (
          <fieldset disabled={busy !== null} className="min-w-0">
            <legend className="sr-only">פלטות מוכנות</legend>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {ACCENT_PALETTE.map(({ hex: preset, name: label }) => {
                const swatch = accentTheme(preset);
                return (
                  <label key={preset} className="relative cursor-pointer">
                    <input
                      type="radio"
                      className="peer sr-only"
                      name={name}
                      checked={hex === preset}
                      onChange={() => choose(preset)}
                    />
                    <span className="flex min-h-11 items-center gap-2 rounded-xl border border-line bg-white px-2 py-2 text-xs font-bold peer-checked:border-accent-ink peer-checked:ring-1 peer-checked:ring-accent-ink peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent-ink">
                      <span
                        aria-hidden
                        className="grid size-6 shrink-0 place-items-center rounded-full"
                        style={{ background: swatch.accent, color: swatch.onAccent }}
                      >
                        {hex === preset && <Check className="size-4" />}
                      </span>
                      {label}
                    </span>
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
              <label className="grid gap-1 text-sm font-bold">
                קוד צבע
                <input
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
                  className="h-11 w-28 rounded-xl border border-field bg-white px-3 font-mono"
                />
              </label>
              {!valid && (
                <p id={inputHint} className="text-sm font-semibold text-danger">
                  הזינו קוד בצורת #123ABC.
                </p>
              )}
            </div>
          </fieldset>
        ) : (
          <Link to="/app/page" className="font-bold text-accent-ink underline underline-offset-4">
            שינוי צבע בעורך העמוד העסקי
          </Link>
        )}
        <div className="mt-4 rounded-xl border border-line bg-white p-3 sm:p-4">
          <p className="text-xs font-bold text-muted">תצוגה מקדימה</p>
          <div
            className="mt-2 flex flex-wrap items-center justify-between gap-3 rounded-lg p-3"
            style={{ background: theme.accentSoft }}
          >
            <span className="min-w-0 wrap-anywhere font-extrabold text-ink">{bundle.business.name}</span>
            <span
              className="rounded-lg px-3 py-2 text-sm font-bold"
              style={{ background: theme.accent, color: theme.onAccent }}
            >
              קביעת תור
            </span>
          </div>
        </div>
      </div>
      <MediaManager bundle={bundle} onChanged={reload} />
      <div className="flex flex-wrap gap-2 border-t border-line pt-5">
        <Button
          size="lg"
          disabled={!valid || busy !== null}
          loading={busy === 'save'}
          onClick={() => void continueStep('save')}
        >
          {he.onboarding.saveAndContinue}
        </Button>
        <Button
          variant="ghost"
          size="lg"
          disabled={!valid || busy !== null}
          loading={busy === 'skip'}
          onClick={() => void continueStep('skip')}
        >
          דילוג — אוסיף תמונות אחר כך
        </Button>
      </div>
    </div>
  );
}
