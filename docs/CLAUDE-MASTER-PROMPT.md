# 9line — Master Product & Engineering Brief
## הנחיה לקלוד / Claude Code

אתה Lead Product Designer, UX Engineer, Full Stack Engineer ו-Technical Architect האחראי להקמת 9line (Nine Line), מערכת SaaS ישראלית עצמאית לניהול תורים, חינמית ללא הגבלת תורים. בעל המוצר הוא בן. פעל לפי האפיון הזה, תוך בדיקת הקוד הקיים והצגת תוכנית עבודה לפני שינויים. אל תעתיק ממשק או נכסים של מוצר מתחרה.

Repository: https://github.com/KtLN2k/9line.git
SSH: git@github.com:KtLN2k/9line.git

## 1. מטרה, קהל והבטחה
- בעלי מספרות, ציפורניים, גבות, קוסמטיקה, טיפוח, מאמני כושר ועסקי שירות קטנים.
- בעל העסק נרשם, יוצר עמוד ממותג, מגדיר שירותים ושעות, ומשתף קישור עם לקוחות. לקוח קובע תור בדקות או פחות, ללא שיחות טלפון וללא התקנת אפליקציה.
- המערכת חינמית לבעל העסק וללקוח: ללא מנוי, ללא מכסת תורים, ללא עמלה על קביעת תור וללא כרטיס אשראי. מחיר השירות עצמו משולם לעסק בנפרד.
- מימון באמצעות שטח פרסום יחיד ולא פולשני בעמוד הציבורי של העסק; פרסום הקשרי לפי קטגוריה, לא לפי מידע אישי. אין פרסום בממשקי הניהול, ההתחברות, פרטי הלקוח או אישור הזמנה. אין להציג הבטחת הכנסות או להפעיל ספק פרסום לפני אישורו והשלמת פרטיות.
- הערך: כל עסק מביא את קהלו באמצעות קישור, QR, Instagram bio ו-WhatsApp. אין צורך במרקטפלייס בשלבים הראשונים.
- מטרה לגרסה ראשונה: פיילוט אמיתי עם 10–20 עסקים, למדוד שימוש חוזר, המרת ביקור לתור, תקלות, עלות תפעול וחשיפות פרסום.

## 2. כיוון חזותי ומותג
- שם: 9line (הגייה: ניין ליין). Wordmark באותיות לטיניות קטנות: 9line. הספרה 9 והנקודה בצבע כתום, line בלבן על רקע כהה או שחור על בהיר. השתמש בקובצי SVG המצורפים; אל תהפוך את הלוגו בגלל RTL. השם טרם נבדק כסימן מסחר או דומיין.
- צבעי בסיס: Ink #141414, Black #111111, Orange #FF7A32, White #FFFFFF, Off-white #F5F5F5, Muted #666666, Border #E5E5E5. טקסט על כתום כהה, לא לבן. כתום כצבע הדגשה בלבד. סטטוסים ירוק כהה/אדום/ענבר, עם אייקון ומלל. בדוק ניגודיות בפועל; צבע אינו אמצעי ההבחנה היחיד.
- טיפוגרפיה: עברית Heebo או Assistant (משקלים 400/500/600/700/800), לטינית Inter או פונט מערכת. אחסן פונט ברישיון מתאים מקומית. כותרות גדולות עם היררכיה, טקסט קצר וקריא, ללא יותר מדי סוגי פונט.
- שתי תמונות הרפרנס: הראשונה (מספרה במובייל) מדגימה תמונות גדולות, היררכיה, כרטיסי שירותים, בורר ימים ושעות ופעולה ראשית דביקה. השנייה (אתר אופנה בשחור-לבן) מדגימה editorial, מרווחים נדיבים, צילום מונוכרומטי, טיפוגרפיה דומיננטית וקומפוזיציה נקייה. אין להעתיק את הממשקים, GAZU, תמונות, לוגואים או נכסי צד שלישי. פתח זהות 9line מקורית.
- אתר שיווקי: אופנתי, חד, שחור-לבן עם כתום, כותרות קצרות, תמונות איכותיות של עסקים מגוונים. מערכת ניהול: פונקציונלית, רקע בהיר, מעט משטחים כהים, לא להפוך כל סעיף לכרטיס; אין גרדיאנטים מוגזמים, זכוכית, הצללות כבדות, קרוסלות אוטומטיות או אינסוף sections.
- ריווח 4/8/12/16/24/32/48/64; רדיוס 8–12 במערכת, 16–24 בכרטיסי תמונות; רוחב תוכן שיווקי עד 1280px; טפסים קריאים. אייקונים עקביים (למשל Lucide).
- Motion: fade/translate קטן 120–240ms, hover עדין, transitions בין שלבי הזמנה, skeleton בזמן טעינה ו-feedback בהצלחה. כבד prefers-reduced-motion. אל תעכב לחיצות או תהליך הזמנה.
- תמונות מקוריות ברישיון מתאים, responsive srcset, WebP/AVIF, lazy loading מתחת לקפל, alt בעברית, שמירת יחס ממדים.

## 3. RTL, שפה ונגישות — דרישות חובה
- כל המערכת בעברית טבעית, html lang="he" dir="rtl"; תפריטים וסרגלי ניווט בצד ימין. השתמש ב-CSS logical properties (margin-inline, padding-inline, inset-inline, text-align:start), לא היפוך ידני נקודתי.
- כתובות URL, מיילים, מספרי טלפון וקוד יוצגו בכיוון LTR מבודד באמצעות bdi/dir. לוגו נשאר LTR. אייקונים כיווניים כמו Back ו-chevron מתהפכים לפי ההקשר, אייקוני שעה/טלפון לא.
- מטבע ₪, locale he-IL, תצוגת 24 שעות, שבוע ישראלי מתחיל ביום ראשון, אזור זמן Asia/Jerusalem כברירת מחדל לעסק; אחסן מועדים ב-UTC, התחשב בשעון קיץ ובשעות לא קיימות או כפולות.
- WCAG 2.2 AA כיעד, ניווט מקלדת, focus נראה, aria-label ו-label אמיתיים, הודעות שגיאה נגישות, אזורי מגע 44px לפחות, modal עם ניהול focus, אין גלילה אופקית לא מכוונת.
- לא להשתמש ב-lorem ipsum או תוכן תרגום מכני. הפרד מחרוזות מהלוגיקה להכנה לשפות נוספות.

## 4. מפת מסכים ונתיבים מוצעת
| נתיב | ממשק |
|---|---|
| / | Landing בעברית |
| /login, /register | התחברות והרשמה |
| /onboarding | הקמת עסק |
| /b/:slug | עמוד עסקי ציבורי |
| /b/:slug/book | תהליך הזמנה |
| /booking/:token | אישור, שינוי או ביטול מאובטח |
| /app | סקירה יומית |
| /app/calendar | יומן |
| /app/bookings | תורים |
| /app/services | שירותים |
| /app/customers | לקוחות |
| /app/team | צוות ומשאבים |
| /app/availability | שעות וזמינות |
| /app/page | עריכת עמוד ו-preview |
| /app/settings | הגדרות, אינטגרציות ופרטיות |
| /admin | Super Admin |
| /privacy, /terms, /accessibility, /contact | עמודים תמציתיים |

## 5. Landing — לא אתר מנופח
מקסימום 5 אזורי תוכן קצרים בנוסף ל-header/footer.
1. Header: לוגו, איך זה עובד, יתרונות, שאלות נפוצות, התחברות, פתיחת עסק בחינם.
2. Hero editorial: טקסט גדול "העסק שלך. הזמן שלך." תת-כותרת "עמוד עסקי, יומן ותורים אונליין. חינם, ללא הגבלה." כפתור כתום "פתיחת עסק בחינם", קישור משני "לראות עמוד לדוגמה". קומפוזיציה מקורית עם צילום מונוכרומטי של איש מקצוע ותצוגה קטנה של עמוד הזמנה, ללא העתקת הרפרנס. אין מספרי לקוחות מזויפים.
3. רצועת ערך: 0 ₪ בחודש / תורים ללא הגבלה / עמוד אישי / ללא התקנת אפליקציה.
4. איך זה עובד: פותחים עסק → מגדירים שירותים וזמינות → משתפים קישור ומקבלים תורים. איור מוצר אחד או mockup, לא עשרות cards.
5. תצוגת מוצר: יומן בעל העסק + מסך קביעת תור במובייל, טקסט קצר.
6. FAQ קומפקטי: האם באמת חינם, איך מרוויחים, האם יש מגבלת תורים, האם צריך אפליקציה, איך מבטלים. CTA תחתון ופוטר עם פרטיות ותנאים. לא להוסיף testimonials מומצאים.
- Mobile: header קומפקטי, hero מוערם, CTA ברור ללא צורך בגלילה ארוכה; אין ניווט עצום.
- אין פרסומות באתר השיווקי ב-MVP. אין auto-playing video.

## 6. הרשמה, הרשאות והקמת עסק
- Google OAuth ו-email verified / magic link או סיסמה באמצעות פתרון auth מבוסס ומאובטח. Sign in with Apple כשקיימים credentials ודרישות Apple מאומתות, ללא כפתור שווא. תעד מה חסר. אין להמציא secrets.
- תפקידים: super_admin, business_owner, staff, customer (אופציונלי). השתמש ב-memberships; משתמש יכול להשתייך ליותר מעסק אחד. אין להסתמך על tenant_id שהתקבל מהלקוח ללא אימות בצד שרת.
- onboarding עם שמירה הדרגתית: שם, קטגוריה, כתובת, טלפון, תיאור, slug זמין וייחודי; העלאת לוגו ותמונת שער; שירות ראשון ומחיר/משך; ימי עבודה ושעות; preview ופרסום. אפשר לדלג על תמונות ולהשלים אחר כך.
- slug מנורמל, reserved routes, הגבלת אורך, ייחודיות, תמיכה בכתובת ציבורית קבועה; draft לא חשוף. קישור להעתקה ו-QR.
- מנגנון אימות/שחזור חשבון, logout, sessions, קישור זהויות רק לאחר אימות, הגנה על פעולות ניהול רגישות.

## 7. עמוד עסקי ציבורי
- זהות העסק מובילה: תמונת שער, לוגו, שם, קטגוריה, תיאור, כתובת, שעות, ניווט ויצירת קשר, קישורים לרשתות, גלריה, שירותים עם מחיר ומשך, כפתור קביעת תור.
- Desktop: layout דו-אזורי עם מידע ותמונות בצד אחד ובורר הזמנה בצד שני, sticky רק אם לא מסתיר תוכן; Mobile: תמונת שער קומפקטית, פרטים, שירותים, זמינות, CTA תחתון עם safe area.
- פרסומת יחידה המסומנת "ממומן" ומופרדת מכפתורי הזמנה, לא מעל פעולה ראשית ולא דומה לרכיב שירות. fallback ללא פרסומת כאשר אין מלאי או אין אישור; אין מעקב בנתוני ההזמנה. תבנית פרסום במצב כבוי כברירת מחדל, ללא קוד AdSense אמיתי לפני אישור.
- אין ביקורות ודירוגים מזויפים. מטא נתונים ו-Open Graph לכל עמוד שפורסם; draft/noindex; canonical; אפס מידע אישי בפרסום או metadata.

## 8. קביעת תור — תהליך אמיתי
1. בחירת שירות (שם, מחיר בשקלים, משך).
2. בחירת עובד אם רלוונטי, או "כל עובד פנוי".
3. בחירת תאריך ושעה זמינים בלבד; ניווט שבוע/יום, היום מסומן, ימים לא זמינים מנוטרלים.
4. שם לקוח, טלפון או אימייל לפי הגדרה, אימות ערוץ מתאים, הסכמה למדיניות הביטול והפרטיות; חשבון אינו חובה.
5. סיכום: שירות, עסק, עובד, זמן, מחיר, מדיניות. אישור עם submit יחיד.
6. תשובת הצלחה רק לאחר commit אמיתי בצד שרת; מספר אישור, קובץ ICS והוספה ל-Google Calendar, קישור שינוי/ביטול מאובטח.
- ללא סליקה ב-V1. תור מאושר אוטומטית אם זמין. אופציית אישור ידני רק אם מפותחת במלואה כולל סטטוס ו-expiry.
- אם שעה נתפסה בזמן ההזמנה, החזר 409, הסבר ובחר שעה אחרת בלי לאבד פרטים.
- ביטול/שינוי לפי חלון זמן של העסק; שינוי אטומי שלא משחרר תור קיים לפני הבטחת הזמן החדש. rate limit, anti-bot, idempotency ו-token אקראי בלתי ניתן לניחוש (אחסן hash), תוקף והרשאה מוגבלת. אין PII ב-URL.
- כל אירוע נגיש: loading, empty, offline, error, retry, success, expired, canceled. אל תאשר תור במצב offline.

## 9. מנוע זמינות — לב המוצר
- שירות כולל duration_minutes, buffer_before/after, מחיר באגורות, active, עובדים מורשים.
- לכל עובד שעות שבועיות, הפסקות, חופשות, חריגים לפי תאריך, תורים קיימים, זמן מינימלי מראש, אופק הזמנה ומרווח משבצות כגון 15 דקות.
- לחשב זמינות בשרת ולבדוק מחדש בתוך פעולת הכתיבה. התנגשות כאשר startA < endB וגם endA > startB כולל buffers. אין להסתפק ב-SELECT ואז INSERT נפרדים.
- עבור D1: תכנון נעילה אטומי (למשל טבלת reservations עם UNIQUE(resource_id, tick_utc) למשבצות אחידות, batch אטומי לכל הטווח וביטול/שינוי), או מנגנון שרת מסודר אחר המוכיח התנהגות תחרותית. שמור על דיוק משכים ומרווחים; תעד החלטה ומגבלות. אם נדרש Durable Object שקול trade-offs והצג בדיקות.
- בדוק לפחות שתי בקשות בו-זמנית לאותו זמן, שירותים במשכים שונים, חצייה של חצות, DST, חופשה, ביטול, שינוי, תור ידני ותור ממקור חיצוני.
- סטטוסים: confirmed, canceled, completed, no_show; pending רק אם יש flow מלא. שמור audit trail.

## 10. ממשק עסק
- Dashboard: תורים היום, הבא בתור, תורים השבוע, תפוסה בסיסית, פעילות אחרונה. הכנסה מוצגת כהערכת סכום שירותים שבוצעו, לא ככסף שנגבה.
- יומן Desktop: sidebar ימני, toolbar יום/שבוע/חודש, תור חדש, עובד/שירות, קפיצה להיום. גריד שעות, לחיצה לפרטים, שינוי/ביטול, יצירה ידנית; drag-and-drop רק בהמשך או עם חלופה נגישה ואימות שרת.
- יומן Mobile: ברירת מחדל יום/אג'נדה, שורת ימים אופקית, כרטיס תור עם שעה, שירות, לקוח, סטטוס; תפריט תחתון עד 5 פעולות: היום, יומן, תורים, לקוחות, עוד. CTA הוספה בולט, safe area.
- תורים: חיפוש, פילטרים, סטטוסים, תצוגת פרטים; אפשר לסמן הושלם/לא הגיע, לבטל או להזיז.
- שירותים: CRUD, סדר, מחיר, משך, buffer, צבע, פעיל/לא פעיל, עובדים מורשים; מחיקה אינה מוחקת היסטוריה.
- צוות: בעל עסק יחיד כברירת מחדל; עובדים משויכים לעסק, הרשאות מוגבלות, זמינות עצמאית. אם נדחה UI צוות, מודל הנתונים עדיין תומך בו.
- לקוחות: רשימה, חיפוש, היסטוריית תורים, יצירת קשר, רק המידע הנדרש. אין ייצוא של עסקים אחרים.
- עריכת עמוד: טפסים, תמונות, שינוי מידע, draft/publish, preview מובייל ודסקטופ, קישור ו-QR.
- הגדרות: שעות, הפסקות, חופשות, מדיניות ביטול, אינטגרציות, משתמשים, ייצוא ומחיקת נתונים לפי מדיניות.

## 11. יומנים והתראות
- Google Calendar: OAuth נפרד עם scope מינימלי, tokens מוצפנים בשרת, חידוש והרחקה. בחירת יומן, סנכרון תורים חדשים/עדכון/ביטול באמצעות event id יציב. מניעת כפילויות ו-retry. אם סנכרון דו-כיווני, קרא free/busy לחסימות והגדר טיפול בשינויים חיצוניים. השתמש בשם 9line בלבד.
- לקוחות והעסק יכולים להוריד ICS ללא חשבון חיצוני. ICS אינו סנכרון אוטומטי מלא; עבור Apple Calendar זה פתרון ראשוני.
- התראות: inbox בתוך המערכת, אימיילים טרנזקציוניים לאחר אישור וביטול, תזכורת מתוזמנת, Web Push בהסכמה לפי תמיכת דפדפן/PWA. תור נשמר גם אם שליחת התראה נכשלת.
- outbox/job queue עם retries, backoff, dedupe, dead-letter / דוח כשלים. ביטול תור מבטל תזכורת עתידית. הגדרות opt-in/opt-out לפי סוג.
- WhatsApp/SMS מחוץ ל-MVP בגלל עלות משתנה; אין להעמיד פנים שהן חינמיות. אפשר קישור שיתוף ידני ל-WhatsApp.
- PWA: manifest, icons, install prompt לפי פלטפורמה, service worker לגרסת assets בלבד והודעת offline. לא לשמור PII ב-cache ציבורי ולא להציג ללקוח תור שנקבע ללא שרת.

## 12. Super Admin ומודל עסקי
- הפרדה מוחלטת מתפקיד בעל עסק; dashboard מספר עסקים פעילים, תורים, צפיות, conversion, תקלות, עלויות הודעות/אחסון.
- ניהול עסקים: חיפוש, סטטוס, אימות, השעיה עם סיבה, moderation, audit log. גישה ל-PII רק לפי צורך ובהרשאה, לא ברירת מחדל.
- פרסום עצמאי: advertiser, campaign, creative, קטגוריות, תאריכי פעילות, active/paused, משקל, URL מאושר, זכויות תמונה, תיוג ממומן, impression/click aggregates וייצוא. אפשר להפסיק פרסום בכל רגע. מניעת XSS/redirect זדוני, bot traffic ו-click fraud; ללא fingerprinting או מידע אישי. לא לחייב מפרסם בפועל ב-V1.
- ספק פרסום חיצוני feature flag ורק לאחר עמידה במדיניות ואישור. הפרד analytics אירועים ציבוריים מ-booking data. הצגת פרסומות לפי קטגוריה בלבד; אין פרסום מתחרה ישיר ככל שניתן באמצעות רשימת מפרסמים מאושרת.
- 0 ₪ בחודש, אין הגבלת תורים מסחרית; rate limits נגד שימוש לרעה אינם מכסה מסחרית. בחן עלות תפעול לפי עסק ומדידת RPM אמיתית לפני התחייבות מסחרית ארוכת טווח.

## 13. תשתית וארכיטקטורה
- בדוק repository בפועל: git status, branches, README, AGENTS.md, package manager, קבצים קיימים. שמור שינויים קיימים; אל תניח שה-repo ריק. השתמש בגרסאות stable תואמות לפי תיעוד רשמי עדכני.
- ברירת מחדל: TypeScript strict, React responsive + Vite או framework תואם Workers עם SSR לעמודים ציבוריים אם נדרש SEO, Tailwind CSS, Hono API, Cloudflare Workers, D1, R2, Queues/Cron לפי הצורך, auth library מתוחזקת, schema validation. אם stack קיים טוב, אל תחליף בלי הצדקה. Cloudflare Workers אינו Node מלא: בדוק תאימות runtime.
- מקם packages לפי מבנה הגיוני, לדוגמה apps/web, apps/api, packages/shared, migrations, tests, docs. עדיף monorepo פשוט על microservices. shared types/contracts; schema migrations ממוספרות, never destructive ללא גיבוי ואישור.
- DB מוצע: users, auth_accounts, sessions, businesses, memberships, business_profiles, media, services, staff, staff_services, weekly_hours, availability_exceptions, customers, bookings, booking_reservations, booking_events, booking_tokens, calendar_connections, calendar_events, notification_outbox, notifications, campaigns, creatives, daily_analytics, audit_logs.
- בכל טבלה tenant-specific: business_id, FK והגבלות/אינדקסים מתאימים. Unique slug, unique memberships, UTC timestamps, מחיר integer אגורות, snapshot שם/מחיר/משך בכל תור. הצפנת tokens, backup/restore מתועד, seed מובהק ל-dev בלבד.
- API versioning ו-REST עקבי: public business/service/availability, create/manage booking, owner CRUD/calendar/customers, admin/campaigns; errors מובנים עם code/message, pagination, validation, HTTP status מתאים. תעד OpenAPI או contracts.
- הפרד preview ו-production ב-Worker, DB, R2, queues, secrets, OAuth callback. אין production credentials ב-dev. הגדר .env.example / .dev.vars.example ללא ערכים אמיתיים. migrations ב-preview לפני live; CI typecheck/lint/unit/integration/build.
- אבטחה: server-side authorization בכל פעולה; deny by default, cross-tenant tests, CSRF לפי auth, secure HttpOnly SameSite cookies, CSP, escaping, parameterized SQL, rate limiting, upload MIME/magic bytes/size, no arbitrary HTML, sanitized logs, secrets רק ב-secret manager. אימות webhook. הגבלת admin והמלצה MFA. לא לחשוף גישה ל-R2 פרטי.
- פרטיות: איסוף מידע מינימלי, מסכי מדיניות והסכמה, ייצוא/מחיקה, retention, טיפול בתלונות, אין PII ל-ad providers. נדרש review משפטי ישראלי לפני production ולא להציג נוסח placeholder כהצהרת תאימות.

## 14. Responsive matrix וקבלה חזותית
| רוחב | שיווק | עמוד עסקי | ניהול |
|---|---|---|---|
| 320–479 | stacked hero, CTA מלא | gallery/בחירה אנכית | bottom nav + agenda |
| 480–767 | stacked, 2-column רק אם מתאים | ימים אופקיים, safe-area CTA | agenda, sheets |
| 768–1023 | grid גמיש | תוכן/הזמנה לפי מקום | sidebar מתקפל |
| 1024–1440+ | editorial 2-column | שני אזורים מאוזנים | sidebar ימני + יומן גריד |
- בדוק 320, 375, 390, 430, 768, 1024, 1440; iOS Safari, Android Chrome, desktop Chrome/Safari/Firefox. בדוק zoom 200%, טקסט עברי ארוך, מקלדת במובייל, landscape, reduced motion.
- אין mobile שהוא desktop מכווץ. תכנן wireframe נפרד לכל flow. הצג screenshots בפועל של landing, business page, booking flow, calendar, onboarding ב-desktop/mobile, עם seed מסומן demo. אל תסתפק בתיאור.
- תעד empty/loading/error states בכל מסך. אין כפתורים לא פעילים ללא תווית, mock שמתחזה לפעולה אמיתית, links שבורים, תוכן מדומה ב-production או נתוני הצלחה שקריים.

## 15. תוכנית ביצוע ומסירות
שלב 0 — גילוי ותוכנית: inspect repo, שאל רק החלטות שחוסמות, כתוב docs/PRODUCT.md, DESIGN.md, ARCHITECTURE.md, ROADMAP.md, TEST_PLAN.md, ADRs; תעד assumptions וגרסאות, preview strategy. הצג מפת מסכים ו-wireframes מקוריים. אין שינוי production.
שלב 1 — Foundation: scaffold, RTL design tokens, logo variants, UI primitives, responsive shell, CI, auth model, migrations ו-seed, landing + demo page. acceptance: builds, screenshots, navigation, accessibility.
שלב 2 — Business onboarding/public pages: הרשמה אמיתית, הרשאות, R2, CRUD ופרסום עמוד. acceptance: עסק א' לא רואה/עורך עסק ב', draft מוגן, slug ייחודי, page responsive.
שלב 3 — Booking core: שירותים, זמינות, מניעת התנגשות, booking flow, cancel/reschedule ויומן. acceptance: end-to-end אמיתי מקביעת תור עד ניהול וביטול; concurrency tests.
שלב 4 — Business dashboard: לקוחות, שירותים, צוות לפי scope, analytics בסיסיים, page editor, ניהול ידני. acceptance: UX נייד ומחשב, שינויי נתונים אמיתיים, audit.
שלב 5 — Integrations: ICS, email outbox, Google Calendar כשיש credentials, PWA ו-Push לפי תמיכה. אם חסרים credentials השאר provider כבוי ותעד setup; אין להמציא הצלחות.
שלב 6 — Admin/ads: metrics, moderation, feature flags, contextual campaign slot, פרטיות, תשתית לספק עתידי. acceptance: ads לא מפריעות ל-booking, אין PII, kill switch.
שלב 7 — QA/pilot: responsive screenshots, accessibility, security, performance, restore drill, preview E2E, פיילוט, מסמך go/no-go. production רק באישור מפורש של בן.
- מחוץ ל-V1: סליקה, חשבוניות, marketplace, native iOS/Android, loyalty, AI, ריבוי סניפים, מערכות marketing מורכבות, WhatsApp/SMS אוטומטי בתשלום. mobile = responsive web/PWA, לא שתי אפליקציות נפרדות.
- כל שלב PR קטן ב-branch מתאים, commits ברורים, README בעברית או אנגלית ברורה, מיגרציות ובדיקות. אין force push, אין merge או deploy live ללא אישור, אין למחוק קוד קיים ללא תיאום. אם אין גישה ל-Git/Cloudflare דווח מה חסר.
- לכל PR: מה השתנה, screenshots, בדיקות שבאמת הורצו ותוצאותיהן, מגבלות, migrations, rollback plan, מה נותר. CI נכשל = לא מוכן למיזוג. לא לעקוף check כושל.

## 16. Definition of Done ו-QA
- Playwright E2E: הרשמה/הקמת עסק, פרסום, ביקור לקוח, בחירת שירות וזמן, אישור, תור ביומן, שינוי, ביטול, חזרה לזמינות. בדוק גם mobile viewport.
- Unit/integration: DST, durations, buffers, race, retries, duplicate requests, wrong tenant, forbidden roles, expired token, malformed upload, OAuth error, notification failure, draft, archived services, cache invalidation.
- בדיקות אבטחה לפי threat model; סקירת dependency ו-secrets; accessibility automated + manual keyboard; performance budget עם יעד LCP <=2.5s ו-CLS <=0.1 בתנאי בדיקה מתועדים, לא להצהיר שהושג ללא מדידה.
- רישום logs מובנים ללא PII מיותר, trace id, monitoring/errors, health endpoint שאינו מדליף secrets, backup/restore ו-runbook לתקלות.
- אישור אנושי אחרי preview. עלה לאוויר רק לאחר אישור, CI ירוק, בדיקה ידנית והכנת rollback. אין להעלות פרסומות חיות, לשלוח הודעות ללקוחות אמיתיים או לבצע רכישות ללא אישור.
- בדוח הסופי הפרד מה עובד במציאות, מה mock, מה כבוי, מה דורש credentials, מה טרם נבדק.

## 17. התחלה בפועל
בתגובה ראשונה הצג מצב repository, החלטות ארכיטקטוניות, תוכנית קבצים, סדר PRs, wireframes ותלויות חיצוניות. לאחר מכן בצע רק במסגרת הרשאות וסביבת העבודה שסופקו. אם המשתמש ביקש plan בלבד, אל תשנה קוד. אם ביקש להתחיל פיתוח, התחל ב-branch חדש ויישם שלב ראשון, עם בדיקות אמיתיות. אל תפתח חשבונות או תפעיל שירותים בתשלום בעצמך. אל תנסה לשחזר מוצר מתחרה בצורה זהה.
