import { X } from 'lucide-react';
import { type ReactNode, useEffect, useRef } from 'react';
import { IconButton } from './Button';

interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  /** modal: centered; sheet: bottom sheet on mobile, centered on ≥640px; drawer: full-height side panel */
  variant?: 'modal' | 'sheet' | 'drawer';
  size?: 'sm' | 'md' | 'lg';
}

const widths = { sm: 'sm:max-w-md', md: 'sm:max-w-lg', lg: 'sm:max-w-2xl' };

/**
 * Native <dialog> with showModal(): focus trap, Escape, inert background and focus restore come from the browser.
 */
export function Dialog({
  open,
  onClose,
  title,
  children,
  footer,
  variant = 'sheet',
  size = 'md',
}: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const layout =
    variant === 'drawer'
      ? 'drawer m-0 ms-auto h-dvh max-h-none w-[min(26rem,100vw)] max-w-none rounded-none'
      : variant === 'sheet'
        ? `sheet mx-0 mt-auto mb-0 w-full max-w-none rounded-t-2xl sm:m-auto sm:rounded-2xl ${widths[size]}`
        : `modal m-auto w-[calc(100%-2rem)] rounded-2xl ${widths[size]}`;

  return (
    <dialog
      ref={ref}
      aria-labelledby="dialog-title"
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className={`${layout} bg-white p-0 text-ink`}
    >
      {open && (
        <div className="flex max-h-[min(90dvh,48rem)] flex-col">
          <div className="flex items-center justify-between gap-4 border-b border-line px-5 py-3">
            <h2 id="dialog-title" className="text-lg font-extrabold">
              {title}
            </h2>
            <IconButton label="סגירה" onClick={onClose}>
              <X className="size-5" aria-hidden />
            </IconButton>
          </div>
          <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
          {footer && (
            <div className="pb-safe flex flex-wrap gap-2 border-t border-line px-5 pt-3">{footer}</div>
          )}
        </div>
      )}
    </dialog>
  );
}
