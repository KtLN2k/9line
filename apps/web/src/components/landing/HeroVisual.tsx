import { he } from '@9line/shared/i18n';
import { BookingCardPreview, PhonePreview } from './Previews';

export function HeroVisual() {
  return (
    <div className="landing-hero-visual">
      <img src="/images/hero/barber.webp" width={1200} height={751} alt={he.landing.heroPhotoAlt} fetchPriority="high" className="landing-hero-photo" />
      <PhonePreview className="landing-hero-phone" />
      <BookingCardPreview className="landing-hero-booking" />
    </div>
  );
}
