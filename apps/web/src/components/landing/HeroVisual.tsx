import { he } from '@9line/shared/i18n';
import { HERO_PHOTO } from '../../content/hero';
import { LiveDemo } from './LiveDemo';

export function HeroVisual() {
  return (
    <div className="landing-hero-visual">
      <img
        src={HERO_PHOTO.src}
        srcSet={HERO_PHOTO.srcSet}
        sizes="(min-width: 1024px) 60vw, 100vw"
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
