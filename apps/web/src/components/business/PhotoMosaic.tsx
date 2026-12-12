import type { PublicBusiness } from '@9line/shared';
import { Expand, Images } from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { imageSrc } from '../../lib/api';
import { Lightbox } from './Lightbox';

type Photo = { id: string; alt: string; src?: string; width?: number | null; height?: number | null };

/** Cover first, then the gallery: the business's own photos, in the owner's order. */
export function businessPhotos(b: PublicBusiness): Photo[] {
  const list: Photo[] = [];
  if (b.cover) list.push(b.cover);
  for (const g of b.gallery) if (g.id !== b.cover?.id) list.push(g);
  return list;
}

function Img({ photo, className, eager = false }: { photo: Photo; className: string; eager?: boolean }) {
  return (
    <img
      src={imageSrc(photo)}
      alt={photo.alt}
      width={photo.width ?? undefined}
      height={photo.height ?? undefined}
      loading={eager ? 'eager' : 'lazy'}
      fetchPriority={eager ? 'high' : undefined}
      decoding="async"
      className={`size-full object-cover ${className}`}
    />
  );
}

/**
 * Desktop: one large photo with up to two stacked beside it. Mobile: a swipeable strip where the
 * next photo peeks in, with position dots. Nothing is rendered when the business has no photos.
 */
export function PhotoMosaic({
  business,
  embedded = false,
}: {
  business: PublicBusiness;
  embedded?: boolean;
}) {
  const photos = businessPhotos(business);
  const [viewing, setViewing] = useState<number | null>(null);
  if (photos.length === 0) return null;
  const [main, ...rest] = photos as [Photo, ...Photo[]];
  const side = rest.slice(0, 2);
  const hidden = photos.length - 1 - side.length;
  // Rows are sized by the mosaic, never by a photo's own shape (a tall portrait would otherwise
  // stretch its cell past the mosaic and over the content below).
  const tile = 'min-h-0 overflow-hidden rounded-[18px] bg-paper';
  // Inside another page (landing phone, editor preview) a full-screen viewer would cover the host.
  const open = embedded ? null : setViewing;

  return (
    <>
      <div
        className={`hidden h-[clamp(260px,24cqw,360px)] grid-rows-[minmax(0,1fr)] gap-3 @3xl:grid ${side.length ? 'grid-cols-[minmax(0,2.3fr)_minmax(0,1fr)]' : 'grid-cols-1'}`}
      >
        <div className={tile}>
          <Zoom index={0} total={photos.length} onOpen={open}>
            <Img photo={main} className="" eager />
          </Zoom>
        </div>
        {side.length > 0 && (
          <div
            className={`grid min-h-0 gap-3 ${side.length === 2 ? 'grid-rows-[minmax(0,1fr)_minmax(0,1fr)]' : 'grid-rows-[minmax(0,1fr)]'}`}
          >
            {side.map((p, i) => (
              <div key={p.id} className={`${tile} relative`}>
                <Zoom index={i + 1} total={photos.length} onOpen={open}>
                  <Img photo={p} className="" />
                </Zoom>
                {i === side.length - 1 && hidden > 0 && !embedded && (
                  <button
                    type="button"
                    onClick={() => setViewing(0)}
                    className="press absolute end-3 bottom-3 inline-flex min-h-10 items-center gap-2 rounded-full bg-white px-4 text-[14px] font-bold shadow-[0_6px_20px_-10px_rgb(0_0_0/0.5)] transition-colors hover:bg-paper"
                  >
                    <Images className="size-4" aria-hidden />
                    כל התמונות ({photos.length})
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
      <MobileCarousel photos={photos} onOpen={open} />
      {!embedded && (
        <Lightbox
          photos={photos}
          index={viewing}
          onIndex={setViewing}
          onClose={() => setViewing(null)}
          label={`תמונות · ${business.name}`}
        />
      )}
    </>
  );
}

/** A photo that opens the full-screen viewer; a plain photo when there is no viewer. */
function Zoom({
  index,
  total,
  onOpen,
  children,
}: {
  index: number;
  total: number;
  onOpen: ((i: number) => void) | null;
  children: ReactNode;
}) {
  if (!onOpen) return <>{children}</>;
  return (
    <button
      type="button"
      onClick={() => onOpen(index)}
      aria-label={`הגדלת תמונה ${index + 1} מתוך ${total}`}
      className="photo-zoom group relative block size-full cursor-zoom-in"
    >
      {children}
      <span aria-hidden className="photo-zoom-hint">
        <Expand className="size-4" />
      </span>
    </button>
  );
}

function MobileCarousel({ photos, onOpen }: { photos: Photo[]; onOpen: ((i: number) => void) | null }) {
  const ref = useRef<HTMLUListElement>(null);
  const [active, setActive] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onScroll = () => {
      const first = el.firstElementChild as HTMLElement | null;
      if (!first) return;
      // RTL scroll offsets are negative in most engines; the step is one photo plus the gap.
      const step = first.offsetWidth + 12;
      setActive(Math.min(photos.length - 1, Math.round(Math.abs(el.scrollLeft) / step)));
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, [photos.length]);

  return (
    <div className="relative @3xl:hidden">
      {photos.length > 1 && (
        <span aria-hidden className="photo-count">
          <Images className="size-3.5" />
          <span className="tabular-nums">
            {active + 1}/{photos.length}
          </span>
        </span>
      )}
      {/* Focusable so keyboard users can scroll the photos with the arrow keys. */}
      <ul
        ref={ref}
        aria-label="תמונות העסק"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrollable region must be focusable (WCAG 2.1.1).
        tabIndex={0}
        className="no-scrollbar relative -mx-5 flex snap-x snap-mandatory scroll-px-5 gap-3 overflow-x-auto px-5 @min-[40rem]:-mx-8 @min-[40rem]:scroll-px-8 @min-[40rem]:px-8"
      >
        {photos.map((p, i) => (
          <li
            key={p.id}
            className={`shrink-0 snap-start overflow-hidden rounded-[18px] bg-paper ${photos.length > 1 ? 'aspect-[4/3] w-[82%]' : 'aspect-[16/10] w-full'}`}
          >
            <Zoom index={i} total={photos.length} onOpen={onOpen}>
              <Img photo={p} className="" eager={i === 0} />
            </Zoom>
          </li>
        ))}
      </ul>
      {photos.length > 1 && (
        <div className="mt-3 flex justify-center gap-1.5" aria-hidden>
          {photos.map((p, i) => (
            <span
              key={p.id}
              className={`h-2 rounded-full transition-all duration-[var(--duration-normal)] ${i === active ? 'w-5 bg-accent' : 'w-2 bg-ink/15'}`}
            />
          ))}
        </div>
      )}
    </div>
  );
}
