import { Check, ChevronDown, Loader2 } from 'lucide-react';
import {
  type ComponentProps,
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { ChevronBack, ChevronForward } from '../../components/ui';

/*
 * Pieces of the setup wizard that make it feel like an app on a phone: one action bar pinned to
 * the bottom of the screen (back on the right, next on the left, as Hebrew reads), a step menu
 * that drops down from the step name, and sections that fold open one at a time.
 */

/** Where the current step renders its actions: one slot outside the sliding step card. */
export const WizardBarSlot = createContext<HTMLElement | null>(null);

/** Progress of the whole setup, 0 to 1, for the ring around the next arrow. */
export const WizardProgress = createContext(0);

const RING = 2 * Math.PI * 17;

/**
 * The step's actions. Rendered into the slot, so on a phone it stays pinned above the home
 * indicator while the step scrolls, and on a wide screen it floats under the card.
 */
export function WizardBar({
  onBack,
  backLabel = 'הקודם',
  children,
}: {
  onBack?: () => void;
  backLabel?: string;
  children?: ReactNode;
}) {
  const slot = useContext(WizardBarSlot);
  if (!slot) return null;
  return createPortal(
    <div className="wizard-bar-inner">
      {onBack ? (
        <button type="button" className="wizard-prev press" onClick={onBack}>
          <span className="wizard-prev-icon" aria-hidden>
            <ChevronBack className="size-5" />
          </span>
          <span className="wizard-prev-label">{backLabel}</span>
        </button>
      ) : (
        <span aria-hidden />
      )}
      {children}
    </div>,
    slot,
  );
}

/**
 * The main "next" action: a pill with the arrow in a round chip, ringed by how far along the
 * setup is (the round next button of native onboarding screens).
 */
export function NextButton({
  children,
  loading = false,
  arrow = true,
  className = '',
  type = 'button',
  ...props
}: ComponentProps<'button'> & { loading?: boolean; arrow?: boolean }) {
  const progress = useContext(WizardProgress);
  return (
    <button
      type={type}
      aria-busy={loading || undefined}
      {...props}
      disabled={props.disabled || loading}
      className={`wizard-next press ${className}`}
    >
      <span className="wizard-next-label">{children}</span>
      {arrow && (
        <span className="wizard-next-chip" aria-hidden>
          <svg viewBox="0 0 40 40" className="wizard-next-ring">
            <circle cx="20" cy="20" r="17" className="wizard-next-track" />
            <circle
              cx="20"
              cy="20"
              r="17"
              className="wizard-next-progress"
              strokeDasharray={RING}
              strokeDashoffset={RING * (1 - Math.min(1, Math.max(0, progress)))}
            />
          </svg>
          {loading ? (
            <Loader2 className="wizard-next-arrow size-[1.1rem] animate-spin" />
          ) : (
            <ChevronForward className="wizard-next-arrow size-5" strokeWidth={2.5} />
          )}
        </span>
      )}
    </button>
  );
}

export interface StepInfo {
  label: string;
  /** Can be opened now (done, current, or the next one). */
  reachable: boolean;
  done: boolean;
}

/**
 * "2 · Hours ▾": the step number and name, which open a drop-down list of every step. Picking
 * a done step goes back to it; steps not reached yet are shown but can't be picked.
 */
export function StepMenu({
  steps,
  current,
  onPick,
}: {
  steps: StepInfo[];
  current: number;
  onPick: (n: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  const root = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const total = steps.length;
  const label = steps[current - 1]?.label ?? '';

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        toggle.current?.focus();
      }
    };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  // A new step closes the list.
  // biome-ignore lint/correctness/useExhaustiveDependencies: closes whenever the step changes
  useEffect(() => setOpen(false), [current]);

  return (
    <div ref={root} className="step-menu" data-open={open || undefined}>
      <button
        ref={toggle}
        type="button"
        className="step-menu-toggle press"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="step-menu-num" aria-hidden>
          {current}
        </span>
        <span className="step-menu-text">
          <span className="step-menu-label">{label}</span>
          <span className="step-menu-count">{`שלב ${current} מתוך ${total}`}</span>
        </span>
        <ChevronDown className="step-menu-chevron size-4" aria-hidden />
        <span className="sr-only">: כל השלבים</span>
      </button>
      <nav id={listId} aria-label="שלבי ההקמה" className="step-menu-panel" hidden={!open}>
        <ol className="step-menu-list">
          {steps.map((s, i) => {
            const n = i + 1;
            const isCurrent = n === current;
            const state = isCurrent ? 'current' : s.done ? 'done' : s.reachable ? 'next' : 'locked';
            return (
              <li key={s.label}>
                <button
                  type="button"
                  disabled={!s.reachable}
                  aria-current={isCurrent ? 'step' : undefined}
                  data-state={state}
                  className="step-menu-item"
                  onClick={() => {
                    setOpen(false);
                    if (!isCurrent) onPick(n);
                    toggle.current?.focus();
                  }}
                >
                  <span className="step-menu-item-num" aria-hidden>
                    {s.done && !isCurrent ? <Check className="size-4" strokeWidth={3} /> : n}
                  </span>
                  <span className="sr-only">{`שלב ${n} מתוך ${total}: `}</span>
                  <span className="min-w-0 flex-1 truncate">{s.label}</span>
                  <span className="step-menu-item-state">
                    {isCurrent ? 'כאן עכשיו' : s.done ? 'הושלם' : s.reachable ? 'הבא בתור' : ''}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>
    </div>
  );
}

/**
 * A section that folds open. Siblings share one `open` value in the parent, so opening one
 * closes the others and the step stays short instead of one long scroll.
 */
export function Fold({
  open,
  onToggle,
  icon,
  title,
  summary,
  children,
}: {
  open: boolean;
  onToggle: () => void;
  icon: ReactNode;
  title: string;
  /** What is chosen now, shown under the title while it is folded. */
  summary?: ReactNode;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section className="fold" data-open={open || undefined}>
      <h3 className="m-0">
        <button
          type="button"
          id={`${id}-head`}
          className="fold-head"
          aria-expanded={open}
          aria-controls={`${id}-panel`}
          onClick={onToggle}
        >
          <span className="fold-icon" aria-hidden>
            {icon}
          </span>
          <span className="fold-titles">
            <span className="fold-title">{title}</span>
            {summary != null && <span className="fold-summary">{summary}</span>}
          </span>
          <span className="fold-chevron" aria-hidden>
            <ChevronDown className="size-5" />
          </span>
        </button>
      </h3>
      <div
        id={`${id}-panel`}
        role="region"
        aria-labelledby={`${id}-head`}
        className="fold-panel"
        inert={!open}
      >
        <div className="fold-clip">
          <div className="fold-body">{children}</div>
        </div>
      </div>
    </section>
  );
}
