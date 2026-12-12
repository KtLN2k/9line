import { ACCENT_PALETTE, BRAND_ACCENT, type LogoStyle } from '@9line/shared';
import { Button, Field, Select } from '../ui';

export const BUSINESS_IMAGE_STYLES: { key: LogoStyle; label: string; hint: string }[] = [
  { key: 'auto', label: 'התאמה אוטומטית', hint: 'צילום בעיגול, לוגו במסגרת שמתאימה לו' },
  { key: 'round', label: 'תמונת פרופיל או לוגו עגול', hint: 'מילוי עגול מעל שם העסק' },
  { key: 'horizontal', label: 'לוגו אופקי', hint: 'כל הלוגו מוצג, גם כשהוא רחב' },
  { key: 'text', label: 'שם העסק בלבד', hint: 'השם מעוצב בגופן שנבחר לעמוד' },
];

export function GradientPicker({
  accent,
  end,
  onChange,
}: {
  accent: string;
  end: string | null;
  onChange: (end: string | null) => void;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-3 rounded-xl border border-line bg-white p-3 sm:p-4">
      {end ? (
        <>
          <div
            aria-hidden
            className="h-12 rounded-lg border border-ink/10"
            style={{ background: `linear-gradient(125deg, ${accent}, ${end})` }}
          />
          <div className="grid min-w-0 items-end gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
            <Field label="צבע שני לגרדיאנט">
              {({ id }) => (
                <Select
                  id={id}
                  value={ACCENT_PALETTE.some((option) => option.hex === end) ? end : 'custom'}
                  onChange={(event) => onChange(event.target.value)}
                >
                  <option value="custom" disabled>
                    צבע מותאם
                  </option>
                  {ACCENT_PALETTE.map(({ name, hex }) => (
                    <option key={hex} value={hex}>
                      {name}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <label className="flex min-w-0 items-center justify-between gap-2 text-[14px] font-semibold sm:flex-col sm:items-start sm:gap-1.5">
              התאמה אישית
              <input
                type="color"
                value={end}
                onChange={(event) => onChange(event.target.value)}
                className="h-12 w-16 shrink-0 cursor-pointer rounded-[var(--radius-control)] border border-field/45 bg-paper p-1 sm:w-full"
              />
            </label>
          </div>
          <Button variant="ghost" size="sm" className="self-start" onClick={() => onChange(null)}>
            חזרה לצבע אחד
          </Button>
        </>
      ) : (
        <>
          <p className="text-sm text-muted">שלבו שני צבעים ברקע של עמוד העסק.</p>
          <Button
            variant="secondary"
            size="sm"
            className="self-start"
            onClick={() => onChange(accent === BRAND_ACCENT ? '#b0285c' : BRAND_ACCENT)}
          >
            הוספת גרדיאנט
          </Button>
        </>
      )}
    </div>
  );
}
