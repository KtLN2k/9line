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

// Public details and media from https://idan-tal.co.il/. Prices, durations and slots
// are illustrative. Contact actions are disabled by the sandbox.
export const BARBER_SAMPLE_SLUG = 'demo-idan-tal';
const barberImage = (id: string, alt = '') => ({
  id: `idan-${id}`,
  alt,
  src: `/demo/idan-tal/${id}.webp`,
});

export const BARBER_SAMPLE = PublicBusiness.parse({
  slug: BARBER_SAMPLE_SLUG,
  name: 'עידן טל ברברשופ',
  category: 'barber',
  description:
    'מספרה לגברים, לנוער ולילדים בקריית השרון בנתניה. עידן טל, אלוף הארץ בתספורות גברים לשנת 2019 ומייסד אקדמיה לספרות, מוביל את הצוות.\nמתלבטים בין פייד קצר לתספורת קלאסית? אפשר להתייעץ על אורך השיער, צורת הזקן ואיך לשמור על המראה בבית.',
  timezone: 'Asia/Jerusalem',
  address: 'שדרות טום לנטוס 26, קריית השרון',
  city: 'נתניה',
  phone: '+972504939639',
  whatsapp: '+972504939639',
  instagram: 'idantal_barbershop',
  facebook: 'IdanTalBarberShop',
  tiktok: 'idantalbarber1',
  website: 'https://idan-tal.co.il/',
  publicEmail: null,
  cancellationPolicy: null,
  cancelWindowMinutes: 0,
  logo: barberImage('logo', 'עידן טל ברברשופ'),
  cover: barberImage('studio', 'עמדות התספורת ומראות הקיר במספרה של עידן טל'),
  gallery: [
    { ...barberImage('cut-1', 'פייד קלאסי עם זקן'), width: 800, height: 1000 },
    { ...barberImage('cut-3', 'פוני ישר עם פייד'), width: 800, height: 1000 },
    { ...barberImage('cut-2', 'שיער כסוף עם עיטור לב'), width: 800, height: 1000 },
    { ...barberImage('cut-5', 'פייד וזקן מלא'), width: 640, height: 800 },
    { ...barberImage('cut-12', 'צביעה ורודה וכחולה עם ציור בעורף'), width: 800, height: 1000 },
  ],
  staff: [
    { id: 'idan-tal', name: 'עידן טל' },
    { id: 'idan-team', name: 'צוות המספרה' },
  ],
  services: [
    {
      id: 'idan-cut',
      name: 'תספורת גברים',
      description: 'בחירת אורך וסגנון, תספורת קלאסית או פייד וגימור בקווי המתאר.',
      durationMinutes: 30,
      priceAgorot: 9000,
      priceIsFrom: false,
      image: barberImage('cut-3'),
      combinable: true,
    },
    {
      id: 'idan-beard',
      name: 'עיצוב וטיפוח הזקן',
      description: 'התאמת צורת הזקן למבנה הפנים, קיצור וסידור הקווים.',
      durationMinutes: 20,
      priceAgorot: 5000,
      priceIsFrom: false,
      image: barberImage('cut-5'),
      combinable: true,
    },
    {
      id: 'idan-junior',
      name: 'תספורת ילדים ונוער',
      description: 'בחירת תספורת יחד והתאמה לסוג השיער ולסגנון האישי.',
      durationMinutes: 30,
      priceAgorot: 7500,
      priceIsFrom: false,
      image: barberImage('junior'),
    },
    {
      id: 'idan-shave',
      name: 'גילוח בתער',
      description: 'גילוח מסורתי בתער וסידור קווי הלחיים והצוואר.',
      durationMinutes: 20,
      priceAgorot: 5500,
      priceIsFrom: false,
      image: barberImage('beard'),
      combinable: true,
    },
    {
      id: 'idan-face',
      name: 'טיפול פנים לגבר',
      description: 'מסכת פחם שחורה, פילינג עדין ועיסוי פנים.',
      durationMinutes: 25,
      priceAgorot: 8000,
      priceIsFrom: false,
      image: barberImage('black-mask'),
      combinable: true,
    },
    {
      id: 'idan-style',
      name: 'סטיילינג והדרכה אישית',
      description: 'ייעוץ לגבי התספורת והזקן והדגמת שגרת טיפוח בבית.',
      durationMinutes: 30,
      priceAgorot: 10000,
      priceIsFrom: false,
      image: barberImage('personal-guide'),
      combinable: true,
    },
  ],
  hours: [0, 2, 3, 4]
    .map((weekday) => ({ weekday, startMinute: 600, endMinute: 1110 }))
    .concat([{ weekday: 5, startMinute: 540, endMinute: 780 }]),
  isDemo: true,
  sandbox: true,
  bookingEnabled: true,
  theme: { accent: '#e6bd8f', gradientEnd: '#1a1a1a', font: 'heebo', logoStyle: 'round' },
});

export function sampleForSlug(slug: string) {
  return [SAMPLE_BUSINESS, BARBER_SAMPLE].find((sample) => sample.slug === slug);
}
