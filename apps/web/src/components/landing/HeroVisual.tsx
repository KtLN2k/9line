import { he } from '@9line/shared/i18n';
import { HERO_PHOTO } from '../../content/hero';
import { BookingCardPreview, PhonePreview } from './Previews';

/** Hero composition: monochrome photo panel + real booking UI layered over it. */
export function HeroVisual() {
  return (
    <div className="relative mx-auto w-full max-w-[40rem] pb-10 lg:pb-0">
      <div className="relative aspect-[4/5] overflow-hidden rounded-[var(--radius-media)] bg-surface-dark sm:aspect-[5/5] lg:aspect-[4/5]">
        {HERO_PHOTO ? (
          <img
            src={HERO_PHOTO.src}
            srcSet={HERO_PHOTO.srcSet}
            sizes="(min-width: 1024px) 40vw, 100vw"
            width={HERO_PHOTO.width}
            height={HERO_PHOTO.height}
            alt={he.landing.heroPhotoAlt}
            fetchPriority="high"
            className="size-full object-cover grayscale"
          />
        ) : (
          <div aria-hidden className="grain relative size-full">
            <span
              className="absolute -bottom-[18%] -start-[6%] select-none text-[34rem] leading-none font-black text-white/[0.04]"
              dir="ltr"
            >
              9
            </span>
            <div className="absolute inset-x-8 top-8 flex flex-col gap-2 text-white/85">
              <span className="h-px w-16 bg-accent" />
              <span className="text-[13px] font-bold tracking-wide">{he.landing.mock.businessName}</span>
              <span className="text-[13px] text-white/60">{he.landing.mock.category}</span>
            </div>
            <div className="absolute inset-x-8 bottom-10 hidden flex-col gap-1 text-white/90 sm:flex">
              {he.landing.mock.agenda.map((a) => (
                <span
                  key={a.time}
                  className="flex items-baseline gap-4 border-t border-white/10 pt-2 text-[15px]"
                >
                  <span dir="ltr" className="w-14 font-extrabold text-accent">
                    {a.time}
                  </span>
                  <span className="font-bold">{a.customer}</span>
                  <span className="text-white/55">{a.service}</span>
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
      <PhonePreview className="absolute -bottom-2 end-2 sm:end-[-1.5rem] lg:-bottom-8 lg:end-[-3rem]" />
      <BookingCardPreview className="absolute top-[38%] start-[-1.5rem] hidden xl:block" />
    </div>
  );
}
