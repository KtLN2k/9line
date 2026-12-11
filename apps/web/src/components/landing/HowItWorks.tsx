import { he } from '@9line/shared/i18n';
import { Sparkles } from 'lucide-react';
import { type CSSProperties, type KeyboardEvent, useEffect, useId, useRef, useState } from 'react';
import { prefersReducedMotion } from '../../lib/scroll';
import { Slashed } from '../ui';

const t = he.landing;

/** Original renders made for 9line (source in docs/art/steps): a calendar, a link, a clock. */
const ART = ['/images/steps/setup.webp', '/images/steps/share.webp', '/images/steps/manage.webp'] as const;
/** How long each step stays up while the steps change by themselves on a phone. */
const STEP_MS = 4800;
const WIDE = '(min-width: 1024px)';

function useWide() {
  const [wide, setWide] = useState(() => typeof window !== 'undefined' && window.matchMedia(WIDE).matches);
  useEffect(() => {
    const mq = window.matchMedia(WIDE);
    const on = () => setWide(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return wide;
}

const num = (i: number) => `(${String(i + 1).padStart(2, '0')})`;

function StepCard({ i, ...rest }: { i: number } & React.HTMLAttributes<HTMLDivElement>) {
  const step = t.steps[i];
  if (!step) return null;
  return (
    <div className="how-card" {...rest}>
      <div className="how-card-head">
        <h3>{step.title}</h3>
        <span className="how-num" dir="ltr" aria-hidden>
          {num(i)}
        </span>
      </div>
      <p>{step.body}</p>
      <img
        className="how-art"
        src={ART[i]}
        alt=""
        width={1000}
        height={800}
        loading="lazy"
        decoding="async"
      />
    </div>
  );
}

export function HowItWorks() {
  const wide = useWide();
  return (
    <section id="how" aria-labelledby="how-title" className="landing-how">
      <div className="how-wrap">
        <header className="how-head">
          <p className="how-kicker">
            <Sparkles className="size-4" aria-hidden />
            {t.howKicker}
          </p>
          <h2 id="how-title" className="how-title">
            <Slashed text={t.howTitle} />
          </h2>
          <p className="how-subtitle">{t.howSubtitle}</p>
        </header>
        {wide ? (
          <ol className="how-cards">
            {t.steps.map((step, i) => (
              <li key={step.title}>
                <StepCard i={i} />
              </li>
            ))}
          </ol>
        ) : (
          <StepTabs />
        )}
      </div>
    </section>
  );
}

/**
 * Phones and tablets: 1, 2, 3 in a column beside one card. The card changes by itself while the
 * section is on screen (never with reduced motion), pauses while focus is inside, and stops for good
 * once the visitor taps a number or swipes the card.
 */
function StepTabs() {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const [active, setActive] = useState(0);
  const [auto, setAuto] = useState(() => !prefersReducedMotion());
  const [inView, setInView] = useState(false);
  const [focused, setFocused] = useState(false);
  const count = t.steps.length;
  const running = auto && inView && !focused;

  useEffect(() => {
    const el = root.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([e]) => setInView(Boolean(e?.isIntersecting)), { threshold: 0.45 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setActive((a) => (a + 1) % count), STEP_MS);
    return () => clearInterval(timer);
  }, [running, count]);

  const choose = (i: number, focus = false) => {
    setAuto(false);
    setActive((i + count) % count);
    if (focus) tabs.current[(i + count) % count]?.focus();
  };
  const onKey = (e: KeyboardEvent) => {
    const go = { ArrowDown: active + 1, ArrowUp: active - 1, Home: 0, End: count - 1 }[e.key];
    if (go === undefined) return;
    e.preventDefault();
    choose(go, true);
  };

  // A swipe across the card: towards the left is "next" in a right-to-left page.
  const startX = useRef<number | null>(null);

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: focus tracking only, to pause the autoplay
    <div
      ref={root}
      className="how-tabs"
      onFocus={() => setFocused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false);
      }}
      style={{ '--how-ms': `${STEP_MS}ms` } as CSSProperties}
    >
      <div role="tablist" aria-label={t.howTabsLabel} aria-orientation="vertical" className="how-tablist">
        {t.steps.map((step, i) => (
          <button
            key={step.title}
            ref={(el) => {
              tabs.current[i] = el;
            }}
            type="button"
            role="tab"
            id={`${id}-tab-${i}`}
            aria-controls={`${id}-panel-${i}`}
            aria-selected={active === i}
            aria-label={t.howTab(i + 1, step.title)}
            tabIndex={active === i ? 0 : -1}
            data-auto={(running && active === i) || undefined}
            className="how-tab"
            onClick={() => choose(i)}
            onKeyDown={onKey}
          >
            {i + 1}
          </button>
        ))}
      </div>
      <div
        className="how-panels"
        onPointerDown={(e) => {
          startX.current = e.clientX;
        }}
        onPointerUp={(e) => {
          if (startX.current === null) return;
          const dx = e.clientX - startX.current;
          startX.current = null;
          if (Math.abs(dx) > 40) choose(active + (dx < 0 ? 1 : -1));
        }}
        onPointerCancel={() => {
          startX.current = null;
        }}
      >
        {t.steps.map((step, i) => (
          <StepCard
            key={step.title}
            i={i}
            role="tabpanel"
            id={`${id}-panel-${i}`}
            aria-labelledby={`${id}-tab-${i}`}
            data-active={active === i}
          />
        ))}
      </div>
    </div>
  );
}
