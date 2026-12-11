import { Loader2 } from 'lucide-react';
import type { ComponentProps } from 'react';
import { Link, type LinkProps } from 'react-router';

export type ButtonVariant = 'primary' | 'dark' | 'secondary' | 'ghost' | 'inverse' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg' | 'xl';

const base =
  'press inline-flex items-center justify-center gap-2 rounded-full font-semibold whitespace-nowrap select-none ' +
  'transition-[background-color,color,border-color,box-shadow,transform] duration-[var(--duration-hover)] ease-[var(--ease-out)] ' +
  'disabled:cursor-not-allowed disabled:opacity-55 aria-disabled:cursor-not-allowed aria-disabled:opacity-55';
const variants: Record<ButtonVariant, string> = {
  primary: 'bg-cta text-on-cta shadow-cta hover:bg-cta-hover',
  dark: 'bg-ink text-white hover:bg-graphite',
  secondary: 'border border-line bg-white text-ink hover:border-accent/40 hover:bg-accent-soft/50',
  ghost: 'text-ink hover:bg-accent-soft',
  inverse: 'bg-white text-ink hover:bg-paper',
  danger: 'border border-danger/25 bg-white text-danger hover:bg-danger/5',
};
const sizes: Record<ButtonSize, string> = {
  sm: 'min-h-9 px-3 text-[14px]',
  md: 'min-h-11 px-5 text-[15px]',
  lg: 'min-h-13 px-7 text-[16px]',
  xl: 'min-h-14 px-8 text-[18px]',
};

export function buttonClass(variant: ButtonVariant = 'primary', size: ButtonSize = 'md', extra = '') {
  return `${base} ${variants[variant]} ${sizes[size]} ${extra}`;
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  className = '',
  children,
  type = 'button',
  ...props
}: ComponentProps<'button'> & { variant?: ButtonVariant; size?: ButtonSize; loading?: boolean }) {
  return (
    <button
      type={type}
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
}: LinkProps & { variant?: ButtonVariant; size?: ButtonSize }) {
  return <Link className={buttonClass(variant, size, className)} {...props} />;
}

export function IconButton({
  label,
  className = '',
  children,
  ...props
}: ComponentProps<'button'> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={`press inline-flex size-11 shrink-0 items-center justify-center rounded-full text-ink hover:bg-accent-soft disabled:opacity-40 ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}
