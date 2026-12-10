/**
 * Hero photography. Drop licensed, monochrome images into public/images/hero/ and fill this in.
 * Until then the hero renders an original typographic composition (no stock imagery is bundled).
 *
 * Expected files (WebP, ~4:5 crop, subject on the start/right third):
 *   public/images/hero/hero-800.webp, hero-1200.webp, hero-1600.webp
 * Record source + license in docs/ASSETS.md.
 */
export interface HeroPhoto {
  src: string;
  srcSet: string;
  width: number;
  height: number;
}

export const HERO_PHOTO: HeroPhoto | null = null;
