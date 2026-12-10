import { SAMPLE_BUSINESS } from '@9line/shared';
import { Hand, Pause, Play, RotateCcw } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BusinessView } from '../business/BusinessView';
import { PhoneMockup } from './PhoneMockup';

/**
 * The landing-page phone: the real MILA sample page (the same components as every business page)
 * running in sandbox mode, played step by step: page → services → date → time → details → confirm
 * → success. It plays only while visible, never with reduced motion unless asked, and stops for
 * good as soon as the visitor touches it, so they can try it themselves. Sandbox mode means no
 * request is made, no time is held and nothing is stored or sent.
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

async function waitFor<T>(find: () => T | null | undefined, signal: AbortSignal, timeout = 4000) {
  const end = Date.now() + timeout;
  for (;;) {
    const el = find();
    if (el) return el;
    if (Date.now() > end) throw new Stopped();
    await sleep(80, signal);
  }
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

/** Eased scroll of one container (never the host page). */
async function glide(box: HTMLElement, top: number, ms: number, signal: AbortSignal) {
  const from = box.scrollTop;
  const to = Math.max(0, Math.min(top, box.scrollHeight - box.clientHeight));
  if (Math.abs(to - from) < 2) return;
  const start = performance.now();
  await new Promise<void>((resolve, reject) => {
    const step = (now: number) => {
      if (signal.aborted) return reject(new Stopped());
      const t = Math.min(1, (now - start) / ms);
      const e = t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
      box.scrollTop = from + (to - from) * e;
      if (t < 1) requestAnimationFrame(step);
      else resolve();
    };
    requestAnimationFrame(step);
  });
}

const valueSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;

export function LiveDemo({ width, label }: { width: string; label: string }) {
  const screen = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const finger = useRef<HTMLSpanElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const [run, setRun] = useState(0);
  const [inView, setInView] = useState(false);
  /** 'auto': playing whenever visible; 'paused': stopped by the visitor (or reduced motion). */
  const [mode, setMode] = useState<'auto' | 'paused'>(() =>
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
      ? 'paused'
      : 'auto',
  );
  const [touched, setTouched] = useState(false);
  const playing = mode === 'auto' && inView;

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setInView(!!e?.isIntersecting), { threshold: 0.4 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const moveFinger = useCallback((el: Element) => {
    const s = screen.current;
    const f = finger.current;
    if (!s || !f) return;
    const sr = s.getBoundingClientRect();
    const scale = sr.width / s.offsetWidth || 1;
    const r = el.getBoundingClientRect();
    const x = (r.left + r.width / 2 - sr.left) / scale;
    const y = (r.top + r.height / 2 - sr.top) / scale;
    f.style.opacity = '1';
    f.style.transform = `translate(${x}px, ${y}px)`;
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: restarts the script per run
  useEffect(() => {
    if (!playing) return;
    const ctrl = new AbortController();
    const signal = ctrl.signal;
    const root = () => screen.current;
    const q = <T extends Element>(sel: string) => root()?.querySelector<T>(sel) ?? null;
    const qa = <T extends Element>(sel: string) => Array.from(root()?.querySelectorAll<T>(sel) ?? []);

    const reveal = async (el: Element) => {
      const s = root();
      if (!s) return;
      const box = scrollParent(el, s);
      if (!box) return;
      const br = box.getBoundingClientRect();
      const r = el.getBoundingClientRect();
      const scale = br.height / box.clientHeight || 1;
      const offset = (r.top - br.top) / scale;
      if (offset < 40 || offset + r.height / scale > box.clientHeight - 140) {
        await glide(box, box.scrollTop + offset - box.clientHeight * 0.35, 700, signal);
      }
    };
    const tap = async (el: HTMLElement, hold = 650) => {
      await reveal(el);
      moveFinger(el);
      await sleep(700, signal);
      finger.current?.setAttribute('data-down', '');
      await sleep(140, signal);
      finger.current?.removeAttribute('data-down');
      el.click();
      await sleep(hold, signal);
    };
    const type = async (input: HTMLInputElement, text: string) => {
      await tap(input, 250);
      for (let i = 1; i <= text.length; i++) {
        valueSetter?.call(input, text.slice(0, i));
        input.dispatchEvent(new Event('input', { bubbles: true }));
        await sleep(85, signal);
      }
      await sleep(300, signal);
    };

    (async () => {
      for (;;) {
        // Fresh page each round.
        setRun((n) => n + 1);
        if (finger.current) finger.current.style.opacity = '0';
        await sleep(60, signal);
        if (scroller.current) scroller.current.scrollTop = 0;
        await sleep(1800, signal);

        const services = await waitFor(() => qa<HTMLInputElement>('input[type=radio]'), signal);
        const label = services[1]?.closest('label');
        if (!label || !scroller.current) throw new Stopped();
        await glide(scroller.current, label.offsetTop - 260, 1400, signal);
        await sleep(500, signal);
        await tap(label, 900);
        const choose = services[0]?.closest('label');
        if (choose) await tap(choose, 900);

        await tap(await waitFor(() => q<HTMLButtonElement>('[data-demo=open-booking]'), signal), 1300);
        const days = await waitFor(() => {
          const d = qa<HTMLButtonElement>('[data-sheet-body] [data-demo=day]:not([disabled])');
          return d.length > 1 ? d : null;
        }, signal);
        const day = days[1];
        if (day) await tap(day, 1100);
        const slots = await waitFor(() => {
          const s = qa<HTMLButtonElement>('[data-sheet-body] [data-demo=slot]');
          return s.length ? s : null;
        }, signal);
        const slot = slots[Math.min(3, slots.length - 1)];
        if (slot) await tap(slot, 900);
        await tap(
          await waitFor(() => q<HTMLButtonElement>('[data-demo=time-next]:not([disabled])'), signal),
          1100,
        );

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
          700,
        );
        await tap(await waitFor(() => q<HTMLButtonElement>('[data-demo=details-next]'), signal), 1500);
        await tap(await waitFor(() => q<HTMLButtonElement>('[data-demo=confirm]'), signal), 400);
        if (finger.current) finger.current.style.opacity = '0';
        await waitFor(() => q('[data-sheet-body] [role=status]'), signal, 5000);
        await sleep(4200, signal);
      }
    })().catch(() => {
      /* stopped, paused or out of view */
    });
    return () => ctrl.abort();
  }, [playing]);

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
  const takeOverIf = (e: { isTrusted: boolean }) => {
    if (e.isTrusted) takeOver();
  };
  const takeOver = () => {
    if (mode === 'paused') return;
    setMode('paused');
    setTouched(true);
    if (finger.current) finger.current.style.opacity = '0';
  };

  return (
    <div ref={host} className="flex flex-col items-center gap-3" style={{ width }}>
      <div
        className="relative"
        onPointerDownCapture={takeOverIf}
        onKeyDownCapture={takeOverIf}
        onWheelCapture={takeOverIf}
        onTouchStartCapture={takeOverIf}
        onFocusCapture={() => {
          if (Date.now() - lastKey.current < 400) takeOver();
        }}
      >
        <PhoneMockup
          width={width}
          label={label}
          screenRef={screen}
          scrollerRef={scroller}
          overlay={<span ref={finger} aria-hidden className="iphone-tap" />}
        >
          <BusinessView key={run} business={SAMPLE_BUSINESS} embedded headingOffset={2} />
        </PhoneMockup>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2 text-[14px]">
        <button
          type="button"
          onClick={() => {
            if (mode === 'auto') {
              setMode('paused');
              if (finger.current) finger.current.style.opacity = '0';
            } else {
              setTouched(false);
              setMode('auto');
            }
          }}
          className="press inline-flex min-h-10 items-center gap-2 rounded-full border border-ink/15 bg-white px-4 font-bold shadow-[0_6px_20px_-12px_rgb(0_0_0/0.4)] transition-colors hover:border-ink/40"
        >
          {mode === 'auto' ? (
            <>
              <Pause className="size-4" aria-hidden />
              עצירת ההדגמה
            </>
          ) : touched ? (
            <>
              <RotateCcw className="size-4" aria-hidden />
              הפעלת ההדגמה מחדש
            </>
          ) : (
            <>
              <Play className="size-4" aria-hidden />
              הפעלת ההדגמה
            </>
          )}
        </button>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-white/90 px-3 py-1.5 text-[13px] text-ink/75">
          <Hand className="size-4" aria-hidden />
          {mode === 'auto' ? 'אפשר לגעת ולנסות' : 'נסו בעצמכם: זו הדגמה, שום תור לא נקבע'}
        </span>
      </div>
    </div>
  );
}
