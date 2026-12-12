import { AlertCircle, ChevronDown } from 'lucide-react';
import { type ComponentProps, type ReactNode, useId } from 'react';

const control =
  'w-full min-w-0 max-w-full min-h-12 rounded-[var(--radius-control)] border border-field/45 bg-paper px-4 text-[16px] text-ink ' +
  'placeholder:text-muted/75 transition-[background-color,border-color,box-shadow] duration-[var(--duration-fast)] hover:border-field ' +
  'focus:border-accent focus:bg-white focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/20 focus-visible:shadow-none ' +
  'aria-invalid:border-danger disabled:bg-paper disabled:text-muted';

interface FieldProps {
  label: string;
  hint?: ReactNode;
  error?: string | null;
  optional?: boolean;
  children: (ids: { id: string; describedBy: string | undefined; invalid: boolean }) => ReactNode;
  className?: string;
}

/** Label + control + hint + error, wired with aria-describedby / aria-invalid. */
export function Field({ label, hint, error, optional, children, className = '' }: FieldProps) {
  const id = useId();
  const hintId = hint && !error ? `${id}-hint` : undefined;
  const errId = error ? `${id}-err` : undefined;
  const describedBy = [hintId, errId].filter(Boolean).join(' ') || undefined;
  return (
    <div className={`flex min-w-0 flex-col gap-1.5 ${className}`}>
      <label htmlFor={id} className="text-[14px] font-semibold text-ink/85">
        {label}
        {optional && <span className="font-normal text-muted"> (לא חובה)</span>}
      </label>
      {children({ id, describedBy, invalid: !!error })}
      {hint && !error && (
        <p id={hintId} className="text-[13px] text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={errId} className="flex items-center gap-1 text-[13px] font-medium text-danger">
          <AlertCircle className="size-4 shrink-0" aria-hidden />
          {error}
        </p>
      )}
    </div>
  );
}

export function Input({ className = '', ...props }: ComponentProps<'input'>) {
  return <input className={`${control} ${className}`} {...props} />;
}

export function Textarea({ className = '', ...props }: ComponentProps<'textarea'>) {
  return <textarea className={`${control} min-h-24 py-3 ${className}`} {...props} />;
}

export function Select({
  className = '',
  controlClassName = '',
  dir,
  ...props
}: ComponentProps<'select'> & { controlClassName?: string }) {
  return (
    <div className={`relative min-w-0 max-w-full ${className}`} dir={dir}>
      <select className={`${control} appearance-none pe-9 ${controlClassName}`} {...props} />
      <ChevronDown
        aria-hidden
        className="pointer-events-none absolute end-3 top-1/2 size-4 -translate-y-1/2 text-muted"
      />
    </div>
  );
}

export function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="flex items-start gap-2 rounded-[var(--radius-control)] bg-danger/8 p-3 text-[14px] font-medium text-danger"
    >
      <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
      {message}
    </div>
  );
}
