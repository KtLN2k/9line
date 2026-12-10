import { he } from '@9line/shared/i18n';
import { AlertTriangle, CheckCircle2, Clock3, Inbox, WifiOff, XCircle } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from './Button';

export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`skeleton ${className}`} aria-hidden />;
}

export function EmptyState({
  title,
  body,
  icon,
  children,
}: {
  title: string;
  body?: string;
  icon?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-[var(--radius-card)] border border-dashed border-field/50 bg-white px-6 py-10 text-center">
      <span className="flex size-12 items-center justify-center rounded-full bg-paper text-gray">
        {icon ?? <Inbox className="size-6" aria-hidden />}
      </span>
      <h2 className="text-lg font-extrabold">{title}</h2>
      {body && <p className="max-w-sm text-[15px] text-muted">{body}</p>}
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
    <div
      role="alert"
      className="flex flex-col items-center gap-3 rounded-[var(--radius-card)] bg-white px-6 py-10 text-center"
    >
      <Icon className="size-7 text-danger" aria-hidden />
      <p className="font-bold">{message}</p>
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
  completed: { cls: 'text-ink bg-ink/8', Icon: CheckCircle2, label: 'הושלם' },
  canceled: { cls: 'text-danger bg-danger/10', Icon: XCircle, label: 'בוטל' },
  no_show: { cls: 'text-warning bg-warning/10', Icon: Clock3, label: 'לא הגיע' },
};

/** Status always shows icon + text; colour is never the only signal. */
export function StatusBadge({ status }: { status: BookingStatus }) {
  const { cls, Icon, label } = statusStyle[status];
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[12px] font-bold ${cls}`}>
      <Icon className="size-3.5" aria-hidden />
      {label}
    </span>
  );
}

export function Badge({
  children,
  tone = 'neutral',
}: {
  children: ReactNode;
  tone?: 'neutral' | 'accent' | 'dark' | 'success' | 'danger';
}) {
  const tones = {
    neutral: 'bg-paper text-ink border border-line',
    accent: 'bg-accent text-ink',
    dark: 'bg-ink text-white',
    success: 'bg-success/10 text-success border border-success/25',
    danger: 'bg-danger/10 text-danger border border-danger/25',
  };
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[12px] font-bold ${tones[tone]}`}
    >
      {children}
    </span>
  );
}
