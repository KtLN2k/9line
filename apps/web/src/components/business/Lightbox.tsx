import { X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { imageSrc } from '../../lib/api';
import { ChevronBack, ChevronForward } from '../ui/DirIcons';

export type LightboxPhoto = {
  id: string;
  alt: string;
  src?: string;
  width?: number | null;
  height?: number | null;
};

/**
 * Full-screen photo viewer: a native modal dialog (focus stays inside, Escape closes, focus returns
 * to the photo that opened it). Next/previous with the buttons, the arrow keys (RTL: left is next)
 * or a horizontal swipe; thumbnails below jump straight to a photo. The page behind does not scroll.
 */
export function Lightbox({
  photos,
  index,
  onIndex,
  onClose,
  label,
}: {
  photos: LightboxPhoto[];
  /** The photo shown, or null when closed. */
  index: number | null;
  onIndex: (i: number) => void;
  onClose: () => void;
  label: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const open = index !== null;
  const count = photos.length;
  const current = open ? photos[index] : undefined;
  // Direction of the last move, so the new photo slides in from the right side.
  const [dir, setDir] = useState<1 | -1>(1);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      const opener = document.activeElement as HTMLElement | null;
      d.showModal();
      const root = document.documentElement;
      const prev = root.style.overflow;
      root.style.overflow = 'hidden';
      return () => {
        root.style.overflow = prev;
        if (d.open) d.close();
        opener?.focus?.({ preventScroll: true });
      };
    }
  }, [open]);

  const go = (step: 1 | -1) => {
    if (index === null || count < 2) return;
    setDir(step);
    onIndex((index + step + count) % count);
  };

  // Swipe: in RTL the next photo sits to the left, so a swipe to the left (finger moving left) goes forward.
  const start = useRef<{ x: number; y: number } | null>(null);

  return (
    <dialog
      ref={ref}
      aria-label={label}
      className="lightbox"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          go(1);
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          go(-1);
        }
      }}
      onClick={(e) => {
        // A click on the dark backdrop (not on the photo or a control) closes.
        if (e.target === e.currentTarget || (e.target as HTMLElement).dataset.backdrop !== undefined)
          onClose();
      }}
    >
      {current && index !== null && (
        <div className="lightbox-body">
          <div className="lightbox-top">
            <p className="lightbox-count" aria-live="polite">
              <span dir="ltr">
                {index + 1} / {count}
              </span>
            </p>
            <button type="button" className="lightbox-btn" onClick={onClose} aria-label="סגירה">
              <X className="size-5" aria-hidden />
            </button>
          </div>
          <div
            className="lightbox-stage"
            data-backdrop=""
            onPointerDown={(e) => {
              start.current = { x: e.clientX, y: e.clientY };
            }}
            onPointerUp={(e) => {
              const s = start.current;
              start.current = null;
              if (!s) return;
              const dx = e.clientX - s.x;
              if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(e.clientY - s.y)) go(dx < 0 ? 1 : -1);
            }}
          >
            <figure key={current.id} className="lightbox-figure" data-dir={dir}>
              <img src={imageSrc(current)} alt={current.alt} className="lightbox-img" draggable={false} />
              {current.alt && <figcaption className="lightbox-caption">{current.alt}</figcaption>}
            </figure>
            {count > 1 && (
              <>
                <button
                  type="button"
                  className="lightbox-btn lightbox-prev"
                  onClick={() => go(-1)}
                  aria-label="התמונה הקודמת"
                >
                  <ChevronBack className="size-6" aria-hidden />
                </button>
                <button
                  type="button"
                  className="lightbox-btn lightbox-next"
                  onClick={() => go(1)}
                  aria-label="התמונה הבאה"
                >
                  <ChevronForward className="size-6" aria-hidden />
                </button>
              </>
            )}
          </div>
          {count > 1 && (
            <ul className="lightbox-thumbs" aria-label="כל התמונות">
              {photos.map((p, i) => (
                <li key={p.id}>
                  <button
                    type="button"
                    aria-current={i === index || undefined}
                    aria-label={`תמונה ${i + 1}${p.alt ? `: ${p.alt}` : ''}`}
                    onClick={() => {
                      setDir(i > index ? 1 : -1);
                      onIndex(i);
                    }}
                  >
                    <img src={imageSrc(p)} alt="" loading="lazy" decoding="async" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </dialog>
  );
}
