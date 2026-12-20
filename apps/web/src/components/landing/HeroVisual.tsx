import { BARBER_SAMPLE, type PublicBusiness } from '@9line/shared';
import { he } from '@9line/shared/i18n';
import { useState } from 'react';
import { HERO_PHOTO } from '../../content/hero';
import { LiveDemo } from './LiveDemo';

export function HeroVisual({
  business,
  intro,
  onAdvance,
}: {
  business: PublicBusiness;
  intro: boolean;
  onAdvance?: () => void;
}) {
  const [fallback, setFallback] = useState<string | null>(null);
  const barber = business.slug === BARBER_SAMPLE.slug;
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
        alt={barber ? he.landing.heroPhotoAlt : ''}
        fetchPriority="low"
        className="landing-hero-photo"
      />
      <img
        src="/images/hero/nail-artist.webp"
        width={1080}
        height={608}
        alt={barber ? '' : 'מניקור בסטודיו לציפורניים'}
        fetchPriority="high"
        className="landing-hero-photo landing-hero-studio"
        style={{ opacity: barber ? 0 : 1 }}
      />
      <div className="landing-hero-phone" key={business.slug}>
        <LiveDemo
          business={business}
          intro={intro}
          onAdvance={onAdvance}
          width="var(--hero-phone-w)"
          label={`הדגמה חיה: קביעת תור בעמוד העסק לדוגמה ${business.name}`}
        />
      </div>
    </div>
  );
}
