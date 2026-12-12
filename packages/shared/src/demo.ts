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
    'MILA הוא סטודיו לציפורניים בתל אביב שמתמחה בלק ג׳ל, מניקור ומבנה אנטומי. בוחרות גוון וגימור יחד בתחילת התור, ויש זמן גם להתלבט.\nאם תרצי לשלב לק ג׳ל ומניקור, אפשר לבחור את שניהם באותו תור ולראות מראש את המחיר ואת משך הטיפול.',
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
  cancellationPolicy: 'אפשר לשנות או לבטל דרך הקישור באישור ההזמנה, עד 24 שעות לפני התור.',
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
      description: 'הכנת הציפורן ומריחת לק ג׳ל בגוון שתבחרי בסטודיו.',
      durationMinutes: 45,
      priceAgorot: 12000,
      priceIsFrom: false,
      image: img('svc-gel', ''),
      combinable: true,
    },
    {
      id: 'sample-manicure',
      name: 'מניקור',
      description: 'שיוף, עיצוב הציפורן וסידור העור סביבה. אפשר לשלב עם לק ג׳ל.',
      durationMinutes: 30,
      priceAgorot: 8000,
      priceIsFrom: false,
      image: img('svc-manicure', ''),
      combinable: true,
    },
    {
      id: 'sample-builder',
      name: 'מבנה אנטומי',
      description: 'בנייה עדינה על הציפורן הטבעית וגימור בגוון לבחירתך.',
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
  theme: { accent: '#85465f', gradientEnd: '#d48a9a', font: 'heebo', logoStyle: 'horizontal' },
});
