import { formatDuration, formatLongDate, formatPrice, formatTime, googleCalendarUrl } from '@9line/shared';
import type { EmailContent } from './email';

/** Hebrew copy for every email 9line sends. Layout lives in email.ts. */

/** "ב" + name; a maqaf joins the prefix to a name that starts with Latin letters or digits ("ב־MILA"). */
function inBiz(name: string): string {
  return /^[A-Za-z0-9]/.test(name) ? `ב־${name}` : `ב${name}`;
}

export function welcomeEmail(o: { name: string | null; origin: string }): EmailContent {
  return {
    subject: 'ברוכים הבאים ל־9line',
    preheader: 'העמוד העסקי והיומן שלכם מוכנים להגדרה.',
    heading: o.name ? `שלום ${o.name}, ברוכים הבאים` : 'ברוכים הבאים ל־9line',
    paragraphs: [
      'החשבון נפתח. בכמה דקות מגדירים שירותים ושעות פעילות, ומקבלים עמוד עסקי שאפשר לקבוע בו תורים.',
      '9line חינמי, בלי מנוי ובלי כרטיס אשראי.',
    ],
    action: { label: 'להמשך ההגדרה', url: `${o.origin}/onboarding` },
    footer: 'קיבלתם את ההודעה כי נפתח חשבון 9line עם הכתובת הזו.',
  };
}

export function verifyEmail(o: { link: string }): EmailContent {
  return {
    subject: 'אימות כתובת האימייל ב־9line',
    preheader: 'לחיצה אחת כדי לאשר את הכתובת.',
    heading: 'אימות כתובת האימייל',
    paragraphs: ['כדי לסיים את פתיחת החשבון, אשרו שהכתובת הזו שייכת לכם.'],
    action: { label: 'אימות האימייל', url: o.link },
    notes: ['הקישור תקף ל־48 שעות ואפשר להשתמש בו פעם אחת.', 'לא פתחתם חשבון? אפשר להתעלם מההודעה.'],
    footer: 'קיבלתם את ההודעה כי מישהו נרשם ל־9line עם הכתובת הזו.',
  };
}

export function resetEmail(o: { link: string }): EmailContent {
  return {
    subject: 'איפוס סיסמה ב־9line',
    preheader: 'קישור לבחירת סיסמה חדשה, תקף לשעה.',
    heading: 'איפוס סיסמה',
    paragraphs: ['קיבלנו בקשה לאיפוס הסיסמה של החשבון שלכם.'],
    action: { label: 'בחירת סיסמה חדשה', url: o.link },
    notes: [
      'הקישור תקף לשעה אחת ואפשר להשתמש בו פעם אחת.',
      'לא ביקשתם? אפשר להתעלם מההודעה. הסיסמה לא תשתנה.',
    ],
    footer: 'קיבלתם את ההודעה כי התבקש איפוס סיסמה לחשבון 9line עם הכתובת הזו.',
  };
}

export interface BookingEmailData {
  businessName: string;
  slug: string;
  serviceName: string;
  priceAgorot: number;
  startsAt: number;
  /** End of the visit, for the Google Calendar link; without it the email offers only the .ics file. */
  endsAt?: number | null;
  timeZone: string;
  address: string | null;
  customerName: string;
  customerPhone: string | null;
  bookingId: string;
  origin: string;
  /** Previous start, for reschedule emails. */
  previousStartsAt?: number | null;
  durationMinutes?: number | null;
  businessPhone?: string | null;
  /** The customer's own links (see manage-link.ts); absent when they cannot be derived. */
  manage?: { manage: string; reschedule: string; cancel: string; ics: string } | null;
  /** Until when the customer may change or cancel online (the business's cancellation window). */
  changeDeadline?: number | null;
}

function slotRows(b: BookingEmailData, withPrice = true, forCustomer = true) {
  return [
    { label: 'שירות', value: b.serviceName },
    { label: 'תאריך', value: formatLongDate(b.startsAt, b.timeZone) },
    { label: 'שעה', value: formatTime(b.startsAt, b.timeZone) },
    ...(b.durationMinutes ? [{ label: 'משך', value: formatDuration(b.durationMinutes) }] : []),
    ...(forCustomer ? [{ label: 'בית העסק', value: b.businessName }] : []),
    ...(b.address ? [{ label: 'כתובת', value: b.address }] : []),
    ...(forCustomer && b.businessPhone ? [{ label: 'טלפון העסק', value: b.businessPhone }] : []),
    ...(withPrice && b.priceAgorot > 0 ? [{ label: 'מחיר', value: formatPrice(b.priceAgorot) }] : []),
  ];
}

const CUSTOMER_FOOTER = (b: BookingEmailData) =>
  `קיבלת את ההודעה כי נקבע תור ${inBiz(b.businessName)} דרך 9line. לשאלות אפשר להשיב למייל הזה או לפנות לעסק.`;
const MANAGE_NOTE = 'לשינוי או ביטול: השתמשו בקישור שקיבלתם במסך האישור, או צרו קשר עם העסק.';

/** The manage button, calendar/change/cancel links and the deadline note, or the fallback note. */
function manageParts(b: BookingEmailData): Pick<EmailContent, 'action' | 'links' | 'notes'> {
  if (!b.manage) {
    return { action: { label: 'לעמוד העסק', url: `${b.origin}/b/${b.slug}` }, notes: [MANAGE_NOTE] };
  }
  const deadline =
    b.changeDeadline && b.changeDeadline < b.startsAt
      ? `אפשר לשנות או לבטל אונליין עד ${formatLongDate(b.changeDeadline, b.timeZone)} בשעה ${formatTime(b.changeDeadline, b.timeZone)}. אחר כך, פנו ישירות לעסק.`
      : 'אפשר לשנות או לבטל אונליין עד מועד התור.';
  return {
    action: { label: 'ניהול התור', url: b.manage.manage },
    links: [
      ...(b.endsAt
        ? [
            {
              label: 'הוספה ליומן Google',
              url: googleCalendarUrl({
                title: `${b.serviceName} · ${b.businessName}`,
                startsAt: b.startsAt,
                endsAt: b.endsAt,
                details: 'נקבע דרך 9line',
                location: b.address,
                timeZone: b.timeZone,
              }),
            },
            { label: 'הוספה ליומן iPhone / Outlook', url: b.manage.ics },
          ]
        : [{ label: 'הוספה ליומן', url: b.manage.ics }]),
      { label: 'שינוי מועד', url: b.manage.reschedule },
      { label: 'ביטול התור', url: b.manage.cancel },
    ],
    notes: [deadline, 'הקישורים אישיים ומיועדים רק לך: אל תעבירו את המייל הזה הלאה.'],
  };
}

export function bookingConfirmedEmail(b: BookingEmailData): EmailContent {
  return {
    subject: `התור נקבע · ${b.businessName}`,
    preheader: `${formatLongDate(b.startsAt, b.timeZone)} בשעה ${formatTime(b.startsAt, b.timeZone)}`,
    heading: 'התור נקבע',
    paragraphs: [`שלום ${b.customerName}, התור שלך ${inBiz(b.businessName)} אושר.`],
    details: slotRows(b),
    ...manageParts(b),
    footer: CUSTOMER_FOOTER(b),
  };
}

export function bookingReminderEmail(b: BookingEmailData): EmailContent {
  return {
    subject: `תזכורת לתור · ${b.businessName}`,
    preheader: `${b.serviceName}, ${formatLongDate(b.startsAt, b.timeZone)} בשעה ${formatTime(b.startsAt, b.timeZone)}`,
    heading: 'תזכורת לתור',
    paragraphs: [`שלום ${b.customerName}, מזכירים שיש לך תור ${inBiz(b.businessName)}.`],
    details: slotRows(b),
    ...(() => {
      const m = manageParts(b);
      return {
        ...m,
        notes: ['לא מסתדר? עדיף לבטל או לשנות מראש, כדי שמישהו אחר יוכל לקבל את השעה.', ...(m.notes ?? [])],
      };
    })(),
    footer: CUSTOMER_FOOTER(b),
  };
}

export function bookingRescheduledEmail(b: BookingEmailData): EmailContent {
  const was = b.previousStartsAt
    ? [
        {
          label: 'המועד הקודם',
          value: `${formatLongDate(b.previousStartsAt, b.timeZone)} · ${formatTime(b.previousStartsAt, b.timeZone)}`,
        },
      ]
    : [];
  return {
    subject: `מועד התור עודכן · ${b.businessName}`,
    preheader: `המועד החדש: ${formatLongDate(b.startsAt, b.timeZone)} בשעה ${formatTime(b.startsAt, b.timeZone)}`,
    heading: 'מועד התור עודכן',
    paragraphs: [`שלום ${b.customerName}, התור שלך ${inBiz(b.businessName)} עבר למועד חדש.`],
    details: [...slotRows(b, false), ...was],
    ...manageParts(b),
    footer: CUSTOMER_FOOTER(b),
  };
}

export function bookingCanceledEmail(b: BookingEmailData): EmailContent {
  return {
    subject: `התור בוטל · ${b.businessName}`,
    preheader: `${b.serviceName}, ${formatLongDate(b.startsAt, b.timeZone)}`,
    heading: 'התור בוטל',
    paragraphs: [`שלום ${b.customerName}, התור הזה ${inBiz(b.businessName)} בוטל.`],
    details: slotRows(b, false),
    action: { label: 'קביעת תור חדש', url: `${b.origin}/b/${b.slug}` },
    footer: CUSTOMER_FOOTER(b),
  };
}

export type OwnerEvent = 'booking_created' | 'booking_canceled' | 'booking_rescheduled';

export function ownerBookingEmail(kind: OwnerEvent, b: BookingEmailData): EmailContent {
  const title =
    kind === 'booking_created' ? 'תור חדש' : kind === 'booking_canceled' ? 'תור בוטל' : 'תור הוזז';
  const lead =
    kind === 'booking_created'
      ? `${b.customerName} קבע/ה תור.`
      : kind === 'booking_canceled'
        ? `התור של ${b.customerName} בוטל, והשעה התפנתה.`
        : `התור של ${b.customerName} עבר למועד חדש.`;
  return {
    subject: `${title} · ${b.customerName} · ${formatTime(b.startsAt, b.timeZone)}`,
    preheader: `${b.serviceName}, ${formatLongDate(b.startsAt, b.timeZone)} בשעה ${formatTime(b.startsAt, b.timeZone)}`,
    heading: title,
    paragraphs: [lead],
    details: [
      { label: 'לקוח/ה', value: b.customerName },
      ...(b.customerPhone ? [{ label: 'טלפון', value: b.customerPhone }] : []),
      ...slotRows(b, false, false),
    ],
    action: { label: 'פתיחת התור במערכת', url: `${b.origin}/app/bookings?booking=${b.bookingId}` },
    footer: `קיבלתם את ההודעה כי אתם בעלי ${b.businessName} ב־9line. אפשר לכבות התראות באימייל בהגדרות.`,
  };
}

/** To the owners: a request waits for their yes, with the time it stays open. */
export function ownerRequestEmail(b: BookingEmailData, expiresAt: number): EmailContent {
  const until = `${formatLongDate(expiresAt, b.timeZone)} בשעה ${formatTime(expiresAt, b.timeZone)}`;
  return {
    subject: `בקשה לתור · ${b.customerName} · ${formatTime(b.startsAt, b.timeZone)}`,
    preheader: `${b.serviceName}, ${formatLongDate(b.startsAt, b.timeZone)} בשעה ${formatTime(b.startsAt, b.timeZone)}`,
    heading: 'בקשה חדשה לתור',
    paragraphs: [
      `${b.customerName} ביקש/ה תור. השעה שמורה עד ${until}. אם לא תאשרו עד אז, הבקשה תיסגר והשעה תתפנה.`,
    ],
    details: [
      { label: 'לקוח/ה', value: b.customerName },
      ...(b.customerPhone ? [{ label: 'טלפון', value: b.customerPhone }] : []),
      ...slotRows(b, false, false),
    ],
    action: { label: 'לאישור או דחייה', url: `${b.origin}/app` },
    footer: `קיבלתם את ההודעה כי אתם בעלי ${b.businessName} ב־9line. אפשר לכבות התראות באימייל בהגדרות.`,
  };
}

/** To the customer: the request did not become a booking. */
export function requestClosedEmail(b: BookingEmailData, how: 'declined' | 'expired'): EmailContent {
  return {
    subject: `הבקשה לתור לא אושרה · ${b.businessName}`,
    preheader: `${b.serviceName}, ${formatLongDate(b.startsAt, b.timeZone)}`,
    heading: 'הבקשה לתור לא אושרה',
    paragraphs: [
      how === 'declined'
        ? `שלום ${b.customerName}, ${b.businessName} לא יכולים לקבל את התור הזה. אפשר לבחור מועד אחר.`
        : `שלום ${b.customerName}, ${b.businessName} לא אישרו את הבקשה בזמן, אז השעה שוחררה. אפשר לבחור מועד אחר.`,
    ],
    details: slotRows(b, false),
    action: { label: 'בחירת מועד אחר', url: `${b.origin}/b/${b.slug}` },
    footer: CUSTOMER_FOOTER(b),
  };
}
