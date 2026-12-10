/** The header's height once the page has scrolled (it shrinks from 4rem to 3.5rem). */
const COMPACT_HEADER = 56;
/** Room between the header and a section heading that scrolled into view. */
const GAP = 20;

export function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Glide to a section of the current page so its heading lands fully below the sticky header, then
 * move focus there for keyboard and screen-reader users. Returns false when there is no such section.
 */
export function scrollToSection(id: string): boolean {
  const el = document.getElementById(id);
  if (!el) return false;
  const header = document.querySelector<HTMLElement>('[data-site-header]');
  const top = el.getBoundingClientRect().top + window.scrollY;
  // Past the first few pixels the header is compact; above that it is at full height.
  const headerHeight = top > 24 ? COMPACT_HEADER : (header?.offsetHeight ?? COMPACT_HEADER);
  window.scrollTo({
    top: Math.max(0, top - headerHeight - GAP),
    behavior: prefersReducedMotion() ? 'auto' : 'smooth',
  });
  if (window.location.hash !== `#${id}`) window.history.pushState(null, '', `#${id}`);
  const heading = el.querySelector<HTMLElement>('h2, h1') ?? el;
  if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1');
  heading.focus({ preventScroll: true });
  return true;
}
