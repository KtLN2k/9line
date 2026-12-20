import { formatPrice, type PublicProduct } from '@9line/shared';
import { ListChecks, Package, Store } from 'lucide-react';
import type { ReactNode } from 'react';
import { productPhotoUrl } from '../../lib/api';
import { Heading } from './heading';

export function Catalog({
  id,
  products,
  showingProducts,
  select,
  children,
}: {
  id: string;
  products: PublicProduct[];
  showingProducts: boolean;
  select: (products: boolean) => void;
  children: ReactNode;
}) {
  if (!products.length) return children;
  const single = products.length === 1;
  const width = products.length < 3 ? 'mx-auto max-w-2xl' : products.length === 3 ? 'mx-auto max-w-5xl' : '';
  const columns = single
    ? 'grid-cols-1'
    : products.length === 2
      ? 'grid-cols-2'
      : products.length === 3
        ? 'grid-cols-2 @2xl:grid-cols-3'
        : 'grid-cols-2 @2xl:grid-cols-3 @5xl:grid-cols-4';
  return (
    <div id={id} className="mt-8 scroll-mt-5">
      <div
        role="tablist"
        aria-label="בעסק שלנו"
        className="relative mx-auto grid max-w-md grid-cols-2 rounded-full bg-paper p-1.5"
      >
        <span
          aria-hidden
          className="absolute inset-y-1.5 start-1.5 w-[calc(50%-6px)] rounded-full bg-ink motion-safe:transition-transform motion-safe:duration-300"
          style={{ transform: showingProducts ? 'translateX(-100%)' : 'none' }}
        />
        {[
          { label: 'שירותים', Icon: ListChecks },
          { label: 'מוצרים', Icon: Package },
        ].map(({ label, Icon }, i) => {
          const active = showingProducts === (i === 1);
          return (
            <button
              key={label}
              type="button"
              role="tab"
              id={`${id}-tab-${i}`}
              aria-controls={`${id}-panel-${i}`}
              aria-selected={active}
              tabIndex={active ? 0 : -1}
              onClick={() => select(i === 1)}
              onKeyDown={(e) => {
                if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
                e.preventDefault();
                const next = e.key === 'Home' ? false : e.key === 'End' ? true : !showingProducts;
                select(next);
                document.getElementById(`${id}-tab-${Number(next)}`)?.focus();
              }}
              className={`relative flex min-h-11 items-center justify-center gap-2 rounded-full font-bold motion-safe:transition-colors ${active ? 'text-white' : 'text-muted hover:text-ink'}`}
            >
              <Icon className="size-5" aria-hidden />
              {label}
            </button>
          );
        })}
      </div>
      <div
        id={`${id}-panel-0`}
        role="tabpanel"
        aria-labelledby={`${id}-tab-0`}
        hidden={showingProducts}
        className="catalog-panel"
      >
        {children}
      </div>
      <div
        id={`${id}-panel-1`}
        role="tabpanel"
        aria-labelledby={`${id}-tab-1`}
        // biome-ignore lint/a11y/noNoninteractiveTabindex: the read-only tab panel has no focusable descendants
        tabIndex={0}
        hidden={!showingProducts}
        className={`catalog-panel mt-8 ${width}`}
      >
        <Heading level={2} className="text-[1.625rem] font-black tracking-tight @5xl:text-[2rem]">
          המוצרים שלנו
        </Heading>
        <p className="mt-1 flex items-center gap-2 text-sm text-muted">
          <Store className="size-4 shrink-0 text-accent-ink" aria-hidden />
          לתצוגה בלבד. אפשר לרכוש את המוצרים בעסק.
        </p>
        <ul className={`mt-5 grid gap-3 @2xl:gap-5 ${columns}`}>
          {products.map((p) => {
            const photo = productPhotoUrl(p);
            return (
              <li
                key={p.id}
                className={`min-w-0 overflow-hidden rounded-2xl border border-line bg-white ${single ? 'grid grid-cols-[38%_1fr] items-center' : 'flex flex-col'}`}
              >
                {photo ? (
                  <img
                    loading="lazy"
                    decoding="async"
                    alt=""
                    src={photo}
                    className="aspect-square w-full object-cover"
                  />
                ) : (
                  <div
                    aria-hidden
                    className="grid aspect-square place-items-center bg-accent-soft text-accent-ink"
                  >
                    <Package className="size-12" strokeWidth={1.3} />
                  </div>
                )}
                <div
                  className={`flex min-w-0 flex-1 flex-col gap-1 p-3 wrap-anywhere ${single ? '@2xl:gap-2 @2xl:p-7' : '@2xl:p-4'}`}
                >
                  <Heading level={3} className="text-base leading-tight font-extrabold @2xl:text-lg">
                    {p.name}
                  </Heading>
                  {p.description && <p className="whitespace-pre-line text-sm text-muted">{p.description}</p>}
                  <p className="mt-auto pt-2 text-lg font-black text-accent-ink">
                    {formatPrice(p.priceAgorot)}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
