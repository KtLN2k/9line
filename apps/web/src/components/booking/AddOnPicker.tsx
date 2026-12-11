import { formatPrice, MAX_COMBINED_SERVICES, type PublicService } from '@9line/shared';
import { he } from '@9line/shared/i18n';
import { Check, Plus, Sparkles } from 'lucide-react';
import { fmtMinutes } from '../../lib/format';

const tb = he.booking;

/**
 * "Add to the same visit": checkboxes for the other combinable services, with the visit's new
 * total. Used on the business page under the services and in the booking sheet's service step.
 */
export function AddOnPicker({
  main,
  candidates,
  value,
  onChange,
  total,
  className = '',
}: {
  /** Name of the main service, for the hint. */
  main: string;
  candidates: readonly PublicService[];
  value: readonly string[];
  onChange: (ids: string[]) => void;
  /** The whole visit (main service plus the chosen add-ons). */
  total: PublicService;
  className?: string;
}) {
  const full = value.length >= MAX_COMBINED_SERVICES - 1;
  return (
    <fieldset className={`addon ${className}`} data-addon-picker="">
      <legend className="addon-title">
        <Sparkles className="size-4 text-accent-ink" aria-hidden />
        {tb.addOnTitle}
      </legend>
      <p className="addon-hint">{tb.addOnHint(main)}</p>
      <div className="addon-chips">
        {candidates.map((s) => {
          const on = value.includes(s.id);
          return (
            <label key={s.id} className="addon-chip" data-on={on}>
              <input
                type="checkbox"
                className="sr-only"
                checked={on}
                disabled={!on && full}
                onChange={() => onChange(on ? value.filter((x) => x !== s.id) : [...value, s.id])}
              />
              <span className="addon-mark" aria-hidden>
                {on ? (
                  <Check className="size-3.5" strokeWidth={3} />
                ) : (
                  <Plus className="size-3.5" strokeWidth={2.5} />
                )}
              </span>
              <span className="font-bold">{s.name}</span>
              <span className="addon-meta">
                {fmtMinutes(s.durationMinutes)} · {formatPrice(s.priceAgorot)}
              </span>
            </label>
          );
        })}
      </div>
      {full && <p className="addon-hint">{tb.addOnLimit}</p>}
      <p className="addon-total" aria-live="polite">
        {value.length > 0 && (
          <>
            {tb.addOnTotal}: <b>{fmtMinutes(total.durationMinutes)}</b> ·{' '}
            <b>
              {total.priceIsFrom && he.business.priceFrom}
              {formatPrice(total.priceAgorot)}
            </b>
          </>
        )}
      </p>
    </fieldset>
  );
}
