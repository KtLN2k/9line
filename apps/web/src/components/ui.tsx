import { he } from '@9line/shared/i18n';
import { AlertTriangle, CheckCircle2, Inbox, Loader2, WifiOff, XCircle } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router';

type Variant = 'primary' | 'secondary' | 'ghost' | 'inverse';
type Size = 'md' | 'lg';

const base =
  'inline-flex items-center justify-center gap-2 rounded-[var(--radius-control)] font-bold whitespace-nowrap ' +
  'transition-[background-color,color,transform,border-color] duration-[var(--duration-fast)] ' +
  'active:translate-y-px disabled:cursor-not-allowed disabled:opacity-60 min-h-11';
const variants: Record<Variant, string> = {
  primary: 'bg-accent text-ink hover:bg-[#ff8f52]',
  secondary: 'border-2 border-ink bg-white text-ink hover:bg-cloud',
  ghost: 'text-ink underline-offset-4 hover:underline',
  inverse: 'bg-white text-ink hover:bg-cloud',
};
const sizes: Record<Size, string> = { md: 'px-4 text-[15px]', lg: 'px-6 min-h-13 text-[17px]' };

export function buttonClass(variant: Variant = 'primary', size: Size = 'md', extra = '') {
  return `${base} ${variants[variant]} ${sizes[size]} ${extra}`;
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  className = '',
  children,
  ...props
}: ComponentProps<'button'> & { variant?: Variant; size?: Size; loading?: boolean }) {
  return (
    <button
      type="button"
      className={buttonClass(variant, size, className)}
      aria-busy={loading || undefined}
      {...props}
      disabled={props.disabled || loading}
    >
      {loading && <Loader2 className="size-5 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

export function LinkButton({
  variant = 'primary',
  size = 'md',
  className = '',
  ...props
}: LinkProps & { variant?: Variant; size?: Size }) {
  return <Link className={buttonClass(variant, size, className)} {...props} />;
}

/** Latin text, URLs, phone numbers, emails and codes: isolated LTR inside RTL text. */
export function Ltr({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <bdi dir="ltr" className={className}>
      {children}
    </bdi>
  );
}

export function Logo({
  tone = 'light',
  className = 'h-8 w-auto',
}: {
  tone?: 'light' | 'dark';
  className?: string;
}) {
  // The SVG wordmark is always LTR and never mirrored.
  return (
    <img
      src={tone === 'dark' ? '/logo-on-dark.svg' : '/logo-on-light.svg'}
      alt="9line"
      width={264}
      height={112}
      dir="ltr"
      className={`${className} -my-2 -ms-1`}
    />
  );
}

export function Container({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`mx-auto w-full max-w-[1280px] px-5 sm:px-8 ${className}`}>{children}</div>;
}

export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`skeleton ${className}`} aria-hidden />;
}

export function EmptyState({
  title,
  body,
  children,
}: {
  title: string;
  body?: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-[var(--radius-card)] border border-dashed border-field/60 bg-white p-6">
      <Inbox className="size-6 text-muted" aria-hidden />
      <h2 className="text-lg font-bold">{title}</h2>
      {body && <p className="max-w-prose text-muted">{body}</p>}
      {children}
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
  offline,
}: {
  message: string;
  onRetry?: () => void;
  offline?: boolean;
}) {
  const Icon = offline ? WifiOff : AlertTriangle;
  return (
    <div role="alert" className="flex flex-col items-start gap-3 rounded-[var(--radius-card)] bg-white p-6">
      <Icon className="size-6 text-danger" aria-hidden />
      <p className="font-medium">{message}</p>
      {onRetry && (
        <Button variant="secondary" onClick={onRetry}>
          {he.business.retry}
        </Button>
      )}
    </div>
  );
}

export type BookingStatus = 'confirmed' | 'canceled' | 'completed' | 'no_show';
const statusStyle: Record<BookingStatus, { cls: string; Icon: typeof CheckCircle2; label: string }> = {
  confirmed: { cls: 'text-success bg-success/10', Icon: CheckCircle2, label: 'מאושר' },
  completed: { cls: 'text-success bg-success/10', Icon: CheckCircle2, label: 'הושלם' },
  canceled: { cls: 'text-danger bg-danger/10', Icon: XCircle, label: 'בוטל' },
  no_show: { cls: 'text-warning bg-warning/10', Icon: AlertTriangle, label: 'לא הגיע' },
};

/** Status always shows icon + text; colour is never the only signal. */
export function StatusBadge({ status }: { status: BookingStatus }) {
  const { cls, Icon, label } = statusStyle[status];
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[13px] font-bold ${cls}`}>
      <Icon className="size-4" aria-hidden />
      {label}
    </span>
  );
}

export function DemoTag({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center rounded-full border border-ink/20 bg-white px-2 py-0.5 text-[12px] font-bold text-ink">
      {children}
    </span>
  );
}
