import { he } from '@9line/shared/i18n';
import { MessageCircle, Phone } from 'lucide-react';
import type { ReactNode } from 'react';
import { buttonClass } from '../../components/ui';
import { ApiFailure } from '../../lib/api';

export function PageHeader({
  title,
  eyebrow,
  actions,
}: {
  title: string;
  eyebrow?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow && <p className="text-[14px] text-muted">{eyebrow}</p>}
        <h1 className="text-[1.75rem] leading-tight font-extrabold tracking-tight sm:text-[2rem]">{title}</h1>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Section({
  title,
  description,
  children,
  actions,
}: {
  title: string;
  description?: ReactNode;
  children: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <section className="rounded-[var(--radius-card)] border border-line/70 bg-white p-5 shadow-card sm:p-6">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-[17px] font-extrabold">{title}</h2>
          {description && <p className="mt-1 text-[14px] text-muted">{description}</p>}
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}

/** Accessible on/off switch (a checkbox with role="switch"). */
export function Toggle({
  checked,
  onChange,
  label,
  hint,
  disabled,
  srPrefix,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  hint?: string;
  disabled?: boolean;
  /** Extra context for screen readers when several switches share a visible label (e.g. the weekday). */
  srPrefix?: string;
}) {
  return (
    <label className="flex min-h-11 cursor-pointer items-start gap-3 has-disabled:cursor-not-allowed has-disabled:opacity-60">
      <input
        type="checkbox"
        role="switch"
        aria-checked={checked}
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="peer sr-only"
      />
      <span
        aria-hidden
        className={`relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full px-0.5 transition-colors duration-[var(--duration-fast)] peer-focus-visible:ring-3 peer-focus-visible:ring-accent/60 ${checked ? 'justify-end bg-accent' : 'justify-start bg-field/55'}`}
      >
        <span className="size-5 rounded-full bg-white shadow-sm" />
      </span>
      <span className="flex flex-col">
        <span className="text-[15px] font-bold">
          {srPrefix && <span className="sr-only">{srPrefix}: </span>}
          {label}
        </span>
        {hint && <span className="text-[13px] text-muted">{hint}</span>}
      </span>
    </label>
  );
}

const FIELD_MESSAGES: Record<string, string> = {
  required: 'שדה חובה.',
  too_small: 'קצר מדי.',
  too_big: 'ארוך מדי.',
  invalid_format: 'הפורמט לא תקין.',
  invalid_type: 'ערך לא תקין.',
  invalid_value: 'ערך לא תקין.',
  phone: he.booking.errors.phone,
  email: he.booking.errors.email,
  url: 'כתובת חייבת להתחיל ב־https://',
  instagram: 'שם משתמש לא תקין.',
  facebook: 'שם העמוד או הקישור לא תקינים.',
  tiktok: 'שם משתמש לא תקין.',
  multiple_of_5: 'בכפולות של 5 דקות.',
  range: he.availability.invalidRange,
  overlap: he.availability.overlap,
  taken: he.onboarding.publish.slugTaken,
  too_large: 'הקובץ גדול מדי.',
  type: 'אפשר להעלות JPG, PNG או WebP בלבד.',
  ...he.onboarding.publish.slugErrors,
};

export function fieldMessage(code: string | undefined): string | null {
  if (!code) return null;
  return FIELD_MESSAGES[code] ?? 'ערך לא תקין.';
}

/** Translate an API failure into `{ form, fields }` messages. */
export function describeFailure(err: unknown): { form: string; fields: Record<string, string> } {
  if (err instanceof ApiFailure) {
    const fields: Record<string, string> = {};
    for (const [k, v] of Object.entries(err.fields)) fields[k] = fieldMessage(v) ?? '';
    return { form: err.message, fields };
  }
  return { form: he.errors.INTERNAL, fields: {} };
}

export function shekelsFromAgorot(a: number): string {
  return a % 100 === 0 ? String(a / 100) : (a / 100).toFixed(2);
}

const hhmm = (m: number) =>
  `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/**
 * 24-hour time picker as a native select (consistent across browsers/OS locales, no AM/PM,
 * large touch target, fully keyboard and screen-reader accessible).
 */
export function TimeSelect({
  value,
  onChange,
  step = 15,
  allowEndOfDay = false,
  className = '',
  ...rest
}: {
  value: string;
  onChange: (v: string) => void;
  step?: 5 | 15 | 30;
  allowEndOfDay?: boolean;
  className?: string;
  id?: string;
  'aria-label'?: string;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
}) {
  const options: string[] = [];
  for (let m = 0; m < 1440; m += step) options.push(hhmm(m));
  if (allowEndOfDay) options.push('24:00');
  if (value && !options.includes(value)) options.push(value);
  options.sort();
  return (
    <select
      {...rest}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      dir="ltr"
      className={`min-h-12 rounded-[var(--radius-control)] border border-field/70 bg-white px-3 text-[16px] tabular-nums hover:border-ink/50 focus:border-ink focus-visible:ring-3 focus-visible:ring-accent/60 focus-visible:outline-none ${className}`}
    >
      {options.map((o) => (
        <option key={o} value={o}>
          {o}
        </option>
      ))}
    </select>
  );
}

/** Call and WhatsApp for a customer's E.164 number (owner screens only). */
export function ContactButtons({
  phone,
  size = 'md',
  variant = 'secondary',
}: {
  phone: string | null | undefined;
  size?: 'sm' | 'md';
  variant?: 'secondary' | 'inverse';
}) {
  if (!phone) return null;
  const digits = phone.replace(/[^\d]/g, '');
  return (
    <div className="flex flex-wrap gap-2">
      <a href={`tel:${phone}`} className={buttonClass(variant, size)}>
        <Phone className="size-4" aria-hidden />
        {he.app.contact.call}
      </a>
      <a
        href={`https://wa.me/${digits}`}
        target="_blank"
        rel="noopener noreferrer"
        className={buttonClass(variant, size)}
      >
        <MessageCircle className="size-4" aria-hidden />
        {he.app.contact.whatsapp}
      </a>
    </div>
  );
}
