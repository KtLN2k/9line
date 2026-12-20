import { X } from 'lucide-react';
import {
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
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
const CLOSE_MS = 200;
/** A drag this far down (or a quick flick) closes a bottom sheet. */
const DISMISS_PX = 90;
const DISMISS_VELOCITY = 0.6; // px per ms

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
const isPhoneSheet = () => window.matchMedia?.('(max-width: 639px)').matches ?? false;

/**
 * Native <dialog> with showModal(): focus trap, Escape, inert background and focus restore come
 * from the browser. On phones a sheet behaves like a native one: it slides up, has a grab
 * handle, follows the finger when dragged down, closes past a threshold or on a flick, and
 * slides away when closed (content frozen while it leaves).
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
  const titleId = useId();
  const ref = useRef<HTMLDialogElement>(null);
  const [shown, setShown] = useState(open);
  // What was on screen while open, kept while the closing animation plays.
  const last = useRef({ title, children, footer });
  if (open) last.current = { title, children, footer };
  const view = open ? { title, children, footer } : last.current;

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open) {
      d.removeAttribute('data-closing');
      d.style.transform = '';
      setShown(true);
      if (!d.open) d.showModal();
      return;
    }
    if (!d.open) {
      setShown(false);
      return;
    }
    if (reducedMotion()) {
      d.close();
      setShown(false);
      return;
    }
    d.setAttribute('data-closing', '');
    const t = setTimeout(() => {
      d.removeAttribute('data-closing');
      d.style.transform = '';
      d.close();
      setShown(false);
    }, CLOSE_MS);
    return () => clearTimeout(t);
  }, [open]);

  // Drag-to-dismiss for phone sheets, from the handle and the title row.
  const drag = useRef<{ y: number; t: number; dy: number; v: number } | null>(null);
  function onPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    if (variant !== 'sheet' || !isPhoneSheet() || e.pointerType === 'mouse') return;
    if ((e.target as HTMLElement).closest('button, a, input, select, textarea')) return;
    drag.current = { y: e.clientY, t: e.timeStamp, dy: 0, v: 0 };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // The pointer may already be gone (a very quick tap); dragging still works without capture.
    }
    ref.current?.setAttribute('data-dragging', '');
  }
  function onPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    const g = drag.current;
    const d = ref.current;
    if (!g || !d) return;
    const dy = Math.max(0, e.clientY - g.y);
    const dt = Math.max(1, e.timeStamp - g.t);
    g.v = (dy - g.dy) / dt;
    g.dy = dy;
    g.t = e.timeStamp;
    d.style.transform = `translateY(${dy}px)`;
  }
  function onPointerUp() {
    const g = drag.current;
    const d = ref.current;
    drag.current = null;
    if (!g || !d) return;
    d.removeAttribute('data-dragging');
    if (g.dy > DISMISS_PX || g.v > DISMISS_VELOCITY) {
      onClose();
      return;
    }
    d.setAttribute('data-settling', '');
    d.style.transform = '';
    setTimeout(() => d.removeAttribute('data-settling'), 240);
  }

  const layout =
    variant === 'drawer'
      ? 'drawer m-0 ms-auto h-dvh max-h-none w-[min(26rem,100vw)] max-w-none rounded-none'
      : variant === 'sheet'
        ? `sheet mx-0 mt-auto mb-0 w-full max-w-none rounded-t-[1.25rem] sm:m-auto sm:rounded-2xl ${widths[size]}`
        : `modal m-auto w-[calc(100%-2rem)] rounded-2xl ${widths[size]}`;

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      // A nested crop dialog must not dismiss the editor that opened it.
      onClose={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onCancel={(e) => {
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        onClose();
      }}
      className={`${layout} bg-white p-0 text-ink`}
    >
      {(open || shown) && (
        <div className="flex max-h-[min(90dvh,48rem)] flex-col">
          <div
            className="touch-none select-none"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
          >
            <div className="sheet-handle" aria-hidden />
            <div className="flex items-center justify-between gap-4 border-b border-line px-5 py-3">
              <h2 id={titleId} className="text-lg font-extrabold">
                {view.title}
              </h2>
              <IconButton label="סגירה" onClick={onClose}>
                <X className="size-5" aria-hidden />
              </IconButton>
            </div>
          </div>
          <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-4">{view.children}</div>
          {view.footer && (
            <div className="pb-safe flex flex-wrap gap-2 border-t border-line px-5 pt-3">{view.footer}</div>
          )}
        </div>
      )}
    </dialog>
  );
}
