import { type CSSProperties, type ReactNode, type Ref, useEffect, useRef, useState } from 'react';

/** Logical screen size the content is laid out at (iPhone 15 / 16 class). */
export const SCREEN_W = 393;
export const SCREEN_H = 852;
const STATUS_H = 54;

function StatusBar() {
  return (
    <div
      dir="ltr"
      aria-hidden
      className="absolute inset-x-0 top-0 z-50 flex h-[54px] items-center justify-between bg-white px-8 pt-1 text-[16px] font-semibold text-ink"
    >
      <span className="w-14 text-center tabular-nums">9:41</span>
      <span className="absolute top-[11px] left-1/2 h-[36px] w-[124px] -translate-x-1/2 rounded-full bg-black" />
      <span className="flex items-center gap-1.5">
        <svg width="18" height="12" viewBox="0 0 18 12" fill="currentColor" aria-hidden>
          <rect x="0" y="8" width="3" height="4" rx="1" />
          <rect x="5" y="5.5" width="3" height="6.5" rx="1" />
          <rect x="10" y="3" width="3" height="9" rx="1" />
          <rect x="15" y="0" width="3" height="12" rx="1" />
        </svg>
        <svg width="16" height="12" viewBox="0 0 16 12" fill="currentColor" aria-hidden>
          <path d="M8 2.2c2.3 0 4.4.9 6 2.4l1.1-1.2A10.3 10.3 0 0 0 8 .6 10.3 10.3 0 0 0 .9 3.4L2 4.6a8.6 8.6 0 0 1 6-2.4Zm0 3.3c1.4 0 2.7.5 3.7 1.4l1.1-1.2A7 7 0 0 0 8 3.9a7 7 0 0 0-4.8 1.8l1.1 1.2c1-.9 2.3-1.4 3.7-1.4Zm0 3.3c.6 0 1.1.2 1.5.6L8 11.1 6.5 9.4c.4-.4.9-.6 1.5-.6Z" />
        </svg>
        <span className="relative flex h-[13px] w-[26px] items-center rounded-[4px] border border-ink/40 p-[1.5px]">
          <span className="h-full w-[78%] rounded-[2px] bg-ink" />
          <span className="absolute -right-[3px] h-[4px] w-[1.5px] rounded-r bg-ink/40" />
        </span>
      </span>
    </div>
  );
}

/**
 * iPhone mockup: graphite frame, thin bezel and Dynamic Island. Children are laid out at a real
 * phone width and scaled to the frame; the screen is a containing block for position:fixed, so a
 * page's fixed bar and sheets stay inside the phone.
 */
export function PhoneMockup({
  width,
  children,
  screenRef,
  scrollerRef,
  overlay,
  className = '',
  contentClassName = '',
  label,
}: {
  /** CSS length for the whole device width, e.g. "clamp(240px, 22vw, 320px)". */
  width: string;
  children: ReactNode;
  /** The scaled 393×852 layer (tap indicator coordinates). */
  screenRef?: Ref<HTMLDivElement>;
  /** The scrolling page area under the status bar. */
  scrollerRef?: Ref<HTMLDivElement>;
  /** Drawn above the page, inside the scaled layer. */
  overlay?: ReactNode;
  className?: string;
  /** Extra classes on the scrolling page area (e.g. a fade between demo runs). */
  contentClassName?: string;
  label?: string;
}) {
  const outer = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.7);
  useEffect(() => {
    const el = outer.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setScale(el.clientWidth / SCREEN_W));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <figure className={`iphone ${className}`} style={{ '--w': width } as CSSProperties} aria-label={label}>
      <span aria-hidden className="iphone-btn" style={{ left: -2, top: '17%', height: '4%' }} />
      <span aria-hidden className="iphone-btn" style={{ left: -2, top: '24%', height: '7.5%' }} />
      <span aria-hidden className="iphone-btn" style={{ left: -2, top: '33%', height: '7.5%' }} />
      <span aria-hidden className="iphone-btn" style={{ right: -2, top: '27%', height: '11%' }} />
      <div className="iphone-bezel">
        <div ref={outer} className="iphone-screen">
          <div
            ref={screenRef}
            className="absolute top-0 left-0 origin-top-left"
            style={{ width: SCREEN_W, height: SCREEN_H, transform: `scale(${scale})` }}
          >
            <StatusBar />
            <div
              ref={scrollerRef}
              className={`no-scrollbar absolute inset-x-0 bottom-0 overflow-x-hidden overflow-y-auto overscroll-contain ${contentClassName}`}
              style={{ top: STATUS_H }}
            >
              {children}
            </div>
            <span
              aria-hidden
              className="pointer-events-none absolute bottom-[8px] left-1/2 z-50 h-[5px] w-[134px] -translate-x-1/2 rounded-full bg-ink"
            />
            {overlay}
          </div>
        </div>
      </div>
    </figure>
  );
}
