import { type ReactNode, type Ref, useEffect, useRef, useState } from 'react';

/**
 * Desktop preview: the page laid out at a real desktop width and scaled into the panel, inside a
 * simple browser window. The scaled layer is a containing block for fixed elements, so the page's
 * booking sheet opens inside the window.
 */
export function ScaledPage({
  width = 1280,
  height = 640,
  address,
  children,
  scrollerRef,
}: {
  width?: number;
  /** Visual height of the window body in CSS pixels. */
  height?: number;
  address: string;
  children: ReactNode;
  scrollerRef?: Ref<HTMLDivElement>;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.5);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setScale(el.clientWidth / width));
    ro.observe(el);
    return () => ro.disconnect();
  }, [width]);
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-white shadow-[0_24px_60px_-36px_rgb(0_0_0/0.45)]">
      <div dir="ltr" className="flex items-center gap-2 border-b border-line bg-paper px-3 py-2">
        <span aria-hidden className="flex gap-1.5">
          <span className="size-2.5 rounded-full bg-[#ff5f57]" />
          <span className="size-2.5 rounded-full bg-[#febc2e]" />
          <span className="size-2.5 rounded-full bg-[#28c840]" />
        </span>
        <span className="mx-auto max-w-[70%] truncate rounded-md bg-white px-3 py-0.5 text-[12px] text-muted">
          {address}
        </span>
      </div>
      <div ref={box} className="relative overflow-hidden" style={{ height }}>
        <div
          className="absolute top-0 left-0 origin-top-left"
          style={{ width, height: height / scale, transform: `scale(${scale})` }}
        >
          <div ref={scrollerRef} className="no-scrollbar h-full overflow-y-auto overscroll-contain">
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}
