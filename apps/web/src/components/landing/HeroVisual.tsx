import { he } from '@9line/shared/i18n';
import { useState } from 'react';
import { HERO_PHOTO } from '../../content/hero';
import { LiveDemo } from './LiveDemo';

export function HeroVisual() {
  const [fallback, setFallback] = useState<string | null>(null);
  return (
    <div className="landing-hero-visual">
      <img
        src={fallback ?? HERO_PHOTO.src}
        srcSet={fallback ? undefined : HERO_PHOTO.srcSet}
        onError={(e) => {
          if (fallback) {
            e.currentTarget.hidden = true;
            return;
          }
          setFallback(
            e.currentTarget.currentSrc.endsWith('barber-mobile.webp')
              ? HERO_PHOTO.src
              : '/images/hero/barber-mobile.webp',
          );
        }}
        sizes="100vw"
        width={HERO_PHOTO.width}
        height={HERO_PHOTO.height}
        alt={he.landing.heroPhotoAlt}
        fetchPriority="high"
        className="landing-hero-photo"
      />
      <div className="landing-hero-phone">
        <LiveDemo width="var(--hero-phone-w)" label="הדגמה חיה: קביעת תור בעמוד העסק לדוגמה MILA" />
      </div>
    </div>
  );
}
