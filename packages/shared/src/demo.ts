import { PublicBusiness } from './contracts';

/**
 * The 9line sample page ("MILA"), shipped with the app rather than stored in the database.
 * It is a sandbox: the full booking flow runs in the browser and nothing is sent or stored.
 * The landing-page phone demo shows the same page. Photos live in apps/web/public/demo/mila
 * (see docs/ASSETS.md).
 */
export const SAMPLE_SLUG = 'demo-mila';

const img = (id: string, alt: string) => ({ id: `sample-${id}`, alt, src: `/demo/mila/${id}.webp` });

export const SAMPLE_BUSINESS: PublicBusiness = PublicBusiness.parse({
  slug: SAMPLE_SLUG,
  name: 'MILA סטודיו לציפורניים',
  category: 'nails',
  description:
    'סטודיו בוטיק לציפורניים בתל אביב, עם דגש על תוצאה מדויקת, בריאה ומוקפדת.\nעובדים עם חומרים איכותיים, כלים מעוקרים לכל לקוחה ואווירה שקטה — כדי שתצאי עם ציפורניים שמחזיקות ומרגישות טוב.',
  timezone: 'Asia/Jerusalem',
  address: null,
  city: 'תל אביב',
  // Not a callable number (Israeli subscriber numbers never start with 1); sandbox buttons never dial.
  phone: '+97231234567',
  // Sandbox pages never link out: these buttons only explain what they would open.
  instagram: 'mila.studio.sample',
  facebook: 'mila.studio.sample',
  tiktok: 'mila.studio.sample',
  website: null,
  isDemo: true,
  whatsapp: '+97231234567',
  publicEmail: null,
  cancellationPolicy: 'אפשר לשנות או לבטל עד 24 שעות לפני התור.',
  cancelWindowMinutes: 24 * 60,
  logo: img('logo', 'MILA'),
  cover: img('studio', 'הסטודיו: שולחנות עבודה בהירים, כורסאות ומדפי לקים'),
  gallery: [
    { ...img('hands', 'מניקור בעבודה, ידיים בכפפות שחורות'), width: 388, height: 146 },
    { ...img('polish', 'שלושה בקבוקי לק בגווני ניוד וכתום'), width: 388, height: 128 },
  ],
  staff: [{ id: 'sample-staff', name: 'מילה' }],
  services: [
    {
      id: 'sample-gel',
      name: "לק ג'ל",
      description: null,
      durationMinutes: 45,
      priceAgorot: 12000,
      priceIsFrom: false,
      image: img('svc-gel', ''),
      combinable: true,
    },
    {
      id: 'sample-manicure',
      name: 'מניקור',
      description: null,
      durationMinutes: 30,
      priceAgorot: 8000,
      priceIsFrom: false,
      image: img('svc-manicure', ''),
      combinable: true,
    },
    {
      id: 'sample-builder',
      name: 'מבנה אנטומי',
      description: null,
      durationMinutes: 75,
      priceAgorot: 16000,
      priceIsFrom: false,
      image: img('svc-builder', ''),
    },
  ],
  hours: [0, 1, 2, 3, 4]
    .map((weekday) => ({ weekday, startMinute: 600, endMinute: 1200 }))
    .concat([{ weekday: 5, startMinute: 600, endMinute: 960 }]),
  bookingEnabled: true,
  isPreview: false,
  sandbox: true,
  theme: { accent: null, font: null, logoStyle: 'horizontal' },
});
