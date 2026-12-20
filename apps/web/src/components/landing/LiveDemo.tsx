import { type PublicBusiness, SAMPLE_BUSINESS } from '@9line/shared';
import { Pause, Play, RotateCcw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { prefersReducedMotion } from '../../lib/scroll';
import { BusinessView } from '../business/BusinessView';
import { PhoneMockup } from './PhoneMockup';

/**
 * The landing-page phone: a real sample page (the same components as every business page)
 * in sandbox mode, used the way a person would: the page opens, scrolls, a service is chosen, a day
 * and a time, the details are typed in, the booking is confirmed and the success screen stays until
 * Replay. An arrow cursor glides to each control and clicks exactly where the click lands.
 *
 * It plays when it comes into view. The hero can advance after a full run. Reduced motion: it waits for the visitor to press play.
 * The visitor's own touch, click, wheel or key takes over the phone. Sandbox mode means no request
 * is made, no time is held and nothing is stored or sent.
 */

const SAMPLE_CUSTOMER = { name: 'נועה כהן', phone: '050-0000000' };

class Stopped extends Error {}

function sleep(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) return reject(new Stopped());
    const id = setTimeout(resolve, ms);
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(id);
        reject(new Stopped());
      },
      { once: true },
    );
  });
}

async function waitFor<T>(find: () => T | null | undefined, signal: AbortSignal, timeout = 5000) {
  const end = Date.now() + timeout;
  for (;;) {
    const el = find();
    if (el) return el;
    if (Date.now() > end) throw new Stopped();
    await sleep(60, signal);
  }
}

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/** Run `frame(eased progress)` on every animation frame for `ms`. */
function tween(ms: number, signal: AbortSignal, frame: (e: number) => void) {
  const start = performance.now();
  return new Promise<void>((resolve, reject) => {
    const step = (now: number) => {
      if (signal.aborted) return reject(new Stopped());
      const t = Math.min(1, (now - start) / ms);
      frame(easeInOut(t));
      if (t < 1) requestAnimationFrame(step);
      else resolve();
    };
    requestAnimationFrame(step);
  });
}

function scrollParent(el: Element, stop: Element): HTMLElement | null {
  let p = el.parentElement;
  while (p && p !== stop) {
    // Fixed layers (the booking bar) never need scrolling into view.
    if (getComputedStyle(p).position === 'fixed' && !p.querySelector('[data-sheet-body]')) return null;
    const oy = getComputedStyle(p).overflowY;
    if ((oy === 'auto' || oy === 'scroll') && p.scrollHeight > p.clientHeight) return p;
    p = p.parentElement;
  }
  return null;
}

/** Eased scroll of one container (never the host page), slower for longer distances. */
async function glide(box: HTMLElement, top: number, signal: AbortSignal, ms?: number) {
  const from = box.scrollTop;
  const to = Math.max(0, Math.min(top, box.scrollHeight - box.clientHeight));
  const d = Math.abs(to - from);
  if (d < 2) return;
  await tween(ms ?? Math.min(1500, 520 + d * 1.4), signal, (e) => {
    box.scrollTop = from + (to - from) * e;
  });
}

const valueSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;

type Phase = 'idle' | 'playing' | 'done' | 'stopped';

export function LiveDemo({
  width,
  label,
  business = SAMPLE_BUSINESS,
  intro = false,
  onAdvance,
}: {
  width: string;
  label: string;
  business?: PublicBusiness;
  intro?: boolean;
  onAdvance?: () => void;
}) {
  const screen = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const cursor = useRef<HTMLSpanElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const [run, setRun] = useState(0);
  const [scrolled, setScrolled] = useState(false);
  const [inView, setInView] = useState(false);
  const [phase, setPhase] = useState<Phase>('idle');
  /** Autoplay is allowed once per visit, never with reduced motion. */
  const [autoplay, setAutoplay] = useState(() => !prefersReducedMotion());
  const [fading, setFading] = useState(false);
  const pos = useRef({ x: 300, y: 560 });

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setInView(!!e?.isIntersecting), { threshold: 0.45 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // The page already has a booking CTA in its header. Reveal the fixed action
  // after scrolling past it, so it cannot cover the phone's first screen.
  useEffect(() => {
    const page = scroller.current;
    if (!page) return;
    const update = () => setScrolled(page.scrollTop > 200);
    update();
    page.addEventListener('scroll', update, { passive: true });
    return () => page.removeEventListener('scroll', update);
  }, []);

  // Start on first sight; a run cut short by scrolling away starts over the next time it is seen.
  useEffect(() => {
    if (inView && autoplay && phase === 'idle') setPhase('playing');
    if (!inView && phase === 'playing') setPhase('idle');
  }, [inView, autoplay, phase]);

  // A short first look introduces both pages promptly. Then let each booking finish
  // before changing businesses. A pause, replay or interaction keeps the visitor in control.
  const preview = intro && run === 0 && autoplay;
  useEffect(() => {
    if (!onAdvance || !inView || !autoplay || run || prefersReducedMotion()) return;
    if (!(preview && phase === 'playing') && phase !== 'done') return;
    const timer = window.setTimeout(onAdvance, preview ? 6000 : 4500);
    return () => window.clearTimeout(timer);
  }, [onAdvance, inView, autoplay, run, preview, phase]);

  const setCursor = (x: number, y: number, opacity?: number) => {
    const c = cursor.current;
    if (!c) return;
    pos.current = { x, y };
    c.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    if (opacity !== undefined) c.style.opacity = String(opacity);
  };
  const hideCursor = () => {
    if (cursor.current) cursor.current.style.opacity = '0';
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: one script per run
  useEffect(() => {
    if (phase !== 'playing' || preview) return;
    const ctrl = new AbortController();
    const signal = ctrl.signal;
    const root = () => screen.current;
    const q = <T extends Element>(sel: string) => root()?.querySelector<T>(sel) ?? null;
    const qa = <T extends Element>(sel: string) => Array.from(root()?.querySelectorAll<T>(sel) ?? []);

    /** Element centre in the phone's own (unscaled) coordinates. */
    const centre = (el: Element) => {
      const s = root();
      if (!s) return { x: 0, y: 0 };
      const sr = s.getBoundingClientRect();
      const scale = sr.width / s.offsetWidth || 1;
      const r = el.getBoundingClientRect();
      return { x: (r.left + r.width / 2 - sr.left) / scale, y: (r.top + r.height / 2 - sr.top) / scale };
    };
    /** Bring an element comfortably into view inside its own scroller. */
    const reveal = async (el: Element) => {
      const s = root();
      if (!s) return;
      const box = scrollParent(el, s);
      if (!box) return;
      const br = box.getBoundingClientRect();
      const r = el.getBoundingClientRect();
      const scale = br.height / box.clientHeight || 1;
      const offset = (r.top - br.top) / scale;
      if (offset < 60 || offset + r.height / scale > box.clientHeight - 150) {
        await glide(box, box.scrollTop + offset - box.clientHeight * 0.38, signal);
        await sleep(160, signal);
      }
    };
    /** Glide the cursor on a gentle arc to the element. */
    const moveTo = async (el: Element) => {
      const to = centre(el);
      const from = { ...pos.current };
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const dist = Math.hypot(dx, dy);
      if (cursor.current?.style.opacity !== '1') setCursor(from.x, from.y, 1);
      if (dist < 2) return;
      // Control point off to one side of the straight line: hands move in curves.
      const bend = Math.min(40, dist * 0.12);
      const cx = from.x + dx / 2 - (dy / (dist || 1)) * bend;
      const cy = from.y + dy / 2 + (dx / (dist || 1)) * bend;
      await tween(Math.min(900, 380 + dist * 0.9), signal, (e) => {
        const u = 1 - e;
        setCursor(
          u * u * from.x + 2 * u * e * cx + e * e * to.x,
          u * u * from.y + 2 * u * e * cy + e * e * to.y,
        );
      });
    };
    const tap = async (el: HTMLElement, after = 700) => {
      await reveal(el);
      await moveTo(el);
      await sleep(140, signal);
      const c = cursor.current;
      c?.setAttribute('data-down', '');
      c?.setAttribute('data-click', '');
      await sleep(110, signal);
      el.click();
      c?.removeAttribute('data-down');
      window.setTimeout(() => c?.removeAttribute('data-click'), 420);
      await sleep(after, signal);
    };
    const type = async (input: HTMLInputElement, text: string) => {
      await tap(input, 220);
      for (let i = 1; i <= text.length; i++) {
        valueSetter?.call(input, text.slice(0, i));
        input.dispatchEvent(new Event('input', { bubbles: true }));
        // People type in small bursts.
        await sleep(text[i - 1] === ' ' ? 150 : 55 + ((i * 37) % 60), signal);
      }
      await sleep(320, signal);
    };

    (async () => {
      const page = scroller.current;
      if (!page) throw new Stopped();
      page.scrollTop = 0;
      setCursor(310, 600, 0);
      await sleep(1100, signal);

      // The page: a slow look down to the services, then a service.
      const services = await waitFor(() => qa<HTMLInputElement>('input[type=radio]'), signal);
      const pick = (business.staff.length > 1 ? services[0] : (services[1] ?? services[0]))?.closest('label');
      if (!pick) throw new Stopped();
      await glide(page, Math.max(240, pick.offsetTop - 300), signal, 1500);
      await sleep(450, signal);
      await tap(pick, 650);

      // Date and time.
      await tap(await waitFor(() => q<HTMLButtonElement>('[data-demo=open-booking]'), signal), 900);
      const provider = q<HTMLButtonElement>('[data-sheet-body] [data-demo=provider]');
      if (provider) await tap(provider, 600);
      const days = await waitFor(() => {
        const d = qa<HTMLButtonElement>('[data-sheet-body] [data-demo=day]:not([disabled])');
        return d.length > 1 ? d : null;
      }, signal);
      const day = days[1];
      if (day) await tap(day, 800);
      const slots = await waitFor(() => {
        const s = qa<HTMLButtonElement>('[data-sheet-body] [data-demo=slot]');
        return s.length ? s : null;
      }, signal);
      const slot = slots[Math.min(3, slots.length - 1)];
      if (slot) await tap(slot, 650);
      await tap(
        await waitFor(() => q<HTMLButtonElement>('[data-demo=time-next]:not([disabled])'), signal),
        800,
      );

      // Details, typed.
      await type(
        await waitFor(() => q<HTMLInputElement>('[data-sheet-body] input[autocomplete=name]'), signal),
        SAMPLE_CUSTOMER.name,
      );
      await type(
        await waitFor(() => q<HTMLInputElement>('[data-sheet-body] input[type=tel]'), signal),
        SAMPLE_CUSTOMER.phone,
      );
      await tap(
        await waitFor(() => q<HTMLInputElement>('[data-sheet-body] input[type=checkbox]'), signal),
        500,
      );
      await tap(await waitFor(() => q<HTMLButtonElement>('[data-demo=details-next]'), signal), 1000);

      // Confirm, then the success screen stays.
      await tap(await waitFor(() => q<HTMLButtonElement>('[data-demo=confirm]'), signal), 200);
      await waitFor(() => q('[data-sheet-body] [role=status]'), signal, 6000);
      await sleep(500, signal);
      hideCursor();
      await sleep(900, signal);
      setPhase('done');
    })().catch(() => {
      if (signal.aborted) return;
      hideCursor();
      setPhase('stopped');
    });
    return () => ctrl.abort();
  }, [phase, run, preview]);

  /** Fade the screen, load a fresh page, fade back in and play. */
  const pauseButton = useRef<HTMLButtonElement>(null);
  const replay = () => {
    hideCursor();
    setFading(true);
    window.setTimeout(
      () => {
        setRun((n) => n + 1);
        if (scroller.current) scroller.current.scrollTop = 0;
        setFading(false);
        setAutoplay(true);
        setPhase('playing');
        // A keyboard user who pressed Replay keeps focus on the demo: the pause takes it over.
        if ((document.activeElement as Element | null)?.closest('[data-demo-control]')) {
          requestAnimationFrame(() => pauseButton.current?.focus({ preventScroll: true }));
        }
      },
      prefersReducedMotion() ? 0 : 260,
    );
  };

  // Only the visitor's own input takes over: the script's clicks, focus moves and typed values are
  // not trusted events, and focus counts only right after a real key press (Tab into the phone).
  const lastKey = useRef(0);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.isTrusted) lastKey.current = Date.now();
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, []);
  const takeOver = () => {
    if (phase !== 'playing' && phase !== 'done') return;
    hideCursor();
    setAutoplay(false);
    setPhase('stopped');
  };
  const takeOverIf = (e: { isTrusted: boolean; target: EventTarget }) => {
    if (e.isTrusted && !(e.target as Element).closest?.('[data-demo-control]')) takeOver();
  };

  const big = !fading && (phase === 'done' || (phase === 'idle' && !autoplay));
  const control =
    'press pointer-events-auto flex items-center justify-center rounded-full text-white transition-[opacity,transform,background-color] duration-[var(--duration-button)] ease-[var(--ease-swift)]';
  return (
    <div ref={host} style={{ width }} data-demo-top={scrolled ? undefined : ''}>
      <div
        className="relative"
        onPointerDownCapture={takeOverIf}
        onKeyDownCapture={takeOverIf}
        onWheelCapture={takeOverIf}
        onTouchStartCapture={takeOverIf}
        onFocusCapture={(e) => {
          if (Date.now() - lastKey.current < 400 && !(e.target as Element).closest('[data-demo-control]'))
            takeOver();
        }}
      >
        <PhoneMockup
          width={width}
          label={label}
          screenRef={screen}
          scrollerRef={scroller}
          contentClassName={`transition-opacity duration-[260ms] ease-out ${fading ? 'opacity-0' : 'opacity-100'}`}
          overlay={
            <>
              <span ref={cursor} aria-hidden className="demo-cursor">
                <svg viewBox="0 0 20 24" width="26" height="31" aria-hidden>
                  <path
                    d="M2 1.5v18.2l4.7-4.4 3.1 6.8 3.2-1.4-3.1-6.6h6.4z"
                    fill="#111"
                    stroke="#fff"
                    strokeWidth="1.6"
                    strokeLinejoin="round"
                  />
                </svg>
              </span>
              {/* While it plays: a small, quiet pause. Once stopped (paused, or the visitor took over
                  the phone): the same spot offers a restart. */}
              <button
                ref={pauseButton}
                type="button"
                data-demo-control=""
                aria-label={phase === 'stopped' ? 'הפעלת ההדגמה מחדש' : 'עצירת ההדגמה'}
                onClick={() => {
                  if (phase === 'stopped') return replay();
                  hideCursor();
                  setAutoplay(false);
                  setPhase('stopped');
                }}
                tabIndex={phase === 'playing' || phase === 'stopped' ? 0 : -1}
                aria-hidden={!(phase === 'playing' || phase === 'stopped')}
                className={`${control} absolute bottom-[96px] left-[14px] z-[70] size-10 bg-ink/60 hover:bg-ink/80 ${
                  !fading && (phase === 'playing' || phase === 'stopped')
                    ? ''
                    : 'pointer-events-none! scale-90 opacity-0'
                }`}
              >
                {phase === 'stopped' ? (
                  <RotateCcw className="size-[18px]" strokeWidth={2.5} aria-hidden />
                ) : (
                  <Pause className="size-4" fill="currentColor" strokeWidth={0} aria-hidden />
                )}
              </button>
              {/* The end of the run (or a visitor who prefers less motion): one round button over the screen. */}
              <div className="pointer-events-none absolute inset-0 z-[70] flex items-center justify-center">
                <button
                  type="button"
                  data-demo-control=""
                  data-demo-replay=""
                  onClick={replay}
                  aria-label={phase === 'done' ? 'הפעלת ההדגמה מחדש' : 'הפעלת ההדגמה'}
                  tabIndex={big ? 0 : -1}
                  aria-hidden={!big}
                  className={`${control} size-[76px] bg-ink/85 shadow-[0_12px_32px_-14px_rgb(0_0_0/0.6)] ring-[5px] ring-white/80 hover:bg-ink ${
                    big ? '' : 'pointer-events-none! scale-90 opacity-0'
                  }`}
                >
                  {phase === 'done' ? (
                    <RotateCcw className="size-8" strokeWidth={2.25} aria-hidden />
                  ) : (
                    <Play className="ms-1 size-8" fill="currentColor" strokeWidth={0} aria-hidden />
                  )}
                </button>
              </div>
            </>
          }
        >
          <BusinessView key={run} business={business} embedded headingOffset={2} />
        </PhoneMockup>
      </div>
    </div>
  );
}
