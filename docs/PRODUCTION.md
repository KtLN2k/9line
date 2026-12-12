# סביבת אמת (production), אדמין, גיבויים ובדיקות לפני השקה

המסמך הזה מסכם את מה שצריך כדי להעלות את 9line ללקוחות אמיתיים על `https://9line.co.il`.
הפקודות כאן מריצים מהתיקייה `apps/web`. שום דבר בריפו לא יוצר משאבים ב־Cloudflare ולא פורס לבד.
את הפקודות מריץ בעל החשבון.

## 1. מה כבר מוגדר בקוד

ב־`apps/web/wrangler.jsonc`, הסביבה `production` מוגדרת כך:

| מה | ערך |
|---|---|
| שם ה־Worker | `9line` (נפרד מ־`9line-preview`) |
| כתובת | `PUBLIC_ORIGIN = https://9line.co.il`, ו־Custom Domain על `9line.co.il` |
| תזמון (cron) | `*/15 * * * *` בייצור. מיילים, תזכורות, ניסיונות חוזרים ליומן וניקוי רצים ממנו. ב־Preview אין הרצה מתוזמנת |
| מסד נתונים | D1 בשם `9line-db`, נפרד לגמרי מ־`9line-preview-db` |
| מיגרציות | `../../migrations`, אותן מיגרציות כמו ב־preview |

מסד הייצור `9line-db` קיים ב־Cloudflare והמזהה שלו מוגדר ב־`wrangler.jsonc`.

## 2. הקמה, צעד אחרי צעד

1. **הדומיין פעיל ב־Cloudflare.** הסטטוס של `9line.co.il` צריך להיות Active (הסעיף "הדומיין 9line.co.il" ב־`APP-PLAN.md`).
2. **אימות מסד הנתונים:** בודקים שה־binding בשם `DB` בסביבת `production` מפנה ל־`9line-db` בחשבון Cloudflare.
3. **החלת המיגרציות על הייצור** (0001 עד 0014, לפי הסדר):
   ```sh
   pnpm exec wrangler d1 migrations list 9line-db --env production --remote
   pnpm exec wrangler d1 migrations apply 9line-db --env production --remote
   ```
   **לא מריצים את `seed/dev-demo.sql` על הייצור.** הוא מיועד ל־preview ולמחשב המקומי בלבד.
4. **סודות לסביבת הייצור.** כל סוד נשמר בנפרד לכל סביבה:
   ```sh
   pnpm exec wrangler secret put TOKEN_ENCRYPTION_KEY --env production   # חדש: openssl rand -base64 32, לא של preview
   pnpm exec wrangler secret put SUPER_ADMIN_EMAILS --env production     # המייל שלך (סעיף 3)
   pnpm exec wrangler secret put RESEND_API_KEY --env production
   pnpm exec wrangler secret put EMAIL_FROM --env production             # 9line <no-reply@mail.9line.co.il>
   pnpm exec wrangler secret put GOOGLE_CLIENT_ID --env production
   pnpm exec wrangler secret put GOOGLE_CLIENT_SECRET --env production
   pnpm exec wrangler secret put TWILIO_ACCOUNT_SID --env production         # קוד SMS ב"התורים שלי"
   pnpm exec wrangler secret put TWILIO_AUTH_TOKEN --env production
   pnpm exec wrangler secret put TWILIO_VERIFY_SERVICE_SID --env production
   ```
   **התראות בדפדפן לבעלי עסקים** (אתר, ו־9line שנוסף למסך הבית): מריצים במחשב שלך `node scripts/vapid-keys.mjs production` ומדביקים את שלושת הערכים לפקודות שהוא מדפיס. שומרים את אותו זוג מפתחות לאורך זמן: זוג חדש מחייב כל בעל עסק להפעיל התראות מחדש.
   אפל, התראות לטלפון ופרסומות מתווספים כשהם מוכנים (`SETUP-INTEGRATIONS.md`). `TOKEN_ENCRYPTION_KEY` של הייצור נשמר גם אצלך במקום בטוח: אם הוא אובד, כל עסק יצטרך לחבר מחדש את יומן גוגל.
5. **בנייה ופריסה:**
   ```sh
   CLOUDFLARE_ENV=production pnpm build
   pnpm exec wrangler deploy
   ```
   הבנייה עם `CLOUDFLARE_ENV=production` מייצרת הגדרות של הייצור. `pnpm build` רגיל בונה לפיתוח.
6. **www:** ב־Cloudflare, Rules → Redirect Rules, הפניה קבועה (301) מ־`www.9line.co.il` ל־`https://9line.co.il`, עם שמירת הנתיב. צריך גם רשומת DNS ל־`www` עם הענן הכתום (proxied).
7. **SSL:** ב־SSL/TLS לבחור Full (strict) ולהדליק Always Use HTTPS. ה־Worker כבר שולח `Strict-Transport-Security`.
8. **בדיקה:** `https://9line.co.il/api/v1/health` מחזיר `ok`. אחר כך הרשמה, אישור מייל, פתיחת עסק ותור ניסיון.

## 3. להיות אדמין של הפלטפורמה

אין משתמש אדמין קבוע ואין סיסמת ברירת מחדל. יש שתי דרכים:

**א. דרך הסוד `SUPER_ADMIN_EMAILS`** (מומלץ):
1. `pnpm exec wrangler secret put SUPER_ADMIN_EMAILS --env production` ולהקליד את המייל שלך. אפשר כמה מיילים, מופרדים בפסיק.
2. להירשם ב־`https://9line.co.il/register` עם אותו מייל (או להתחבר עם Google באותו מייל).
3. לאשר את המייל מהקישור שמגיע. **בלי מייל מאומת אין הרשאת אדמין.** כך מי שמכיר את הכתובת שלך לא יכול להירשם איתה ולקבל את ההרשאה.
4. בבקשה הבאה אחרי האישור החשבון הופך לאדמין, ו־`/admin` נפתח. נכתבת רשומה ביומן הביקורת (`admin.grant_from_config`), בלי המייל עצמו.

המייל שמור רק כסוד ב־Cloudflare, לא בקוד ולא ב־Git. כדי להסיר הרשאה, מסירים קודם את המייל מ־`SUPER_ADMIN_EMAILS` ומוודאים שגרסת ה־Worker עם הרשימה המעודכנת פעילה. אחר כך מריצים את הפקודה הבאה. כל עוד המייל ברשימה, הפנייה הבאה של החשבון תחזיר לו את ההרשאה.
```sh
pnpm exec wrangler d1 execute 9line-db --env production --remote \
  --command "UPDATE users SET is_super_admin = 0 WHERE email = 'the-address'"
```

**ב. פקודה חד־פעמית** (אם לא רוצים סוד): להירשם ולאשר מייל, ואז:
```sh
pnpm exec wrangler d1 execute 9line-db --env production --remote \
  --command "UPDATE users SET is_super_admin = 1 WHERE email = 'your-address' AND email_verified = 1"
```

## 4. גיבויים ושחזור

**הגיבוי הראשי הוא Time Travel של D1.** הוא תמיד דולק ולא צריך להגדיר אותו. הוא שומר 7 ימים אחורה בתוכנית החינמית ו־30 ימים ב־Workers Paid ([התיעוד של Cloudflare](https://developers.cloudflare.com/d1/reference/time-travel/)).

```sh
# לראות את נקודת השחזור של עכשיו, או של זמן מסוים
pnpm exec wrangler d1 time-travel info 9line-db --env production
pnpm exec wrangler d1 time-travel info 9line-db --env production --timestamp="2027-01-05T09:00:00+02:00"
# שחזור: דורס את המסד במקום, ומבטל שאילתות שרצות
pnpm exec wrangler d1 time-travel restore 9line-db --env production --timestamp=UNIX_TIMESTAMP
```
לפני שחזור כדאי לרשום את ה־bookmark של עכשיו (`info`), כדי שאפשר יהיה לחזור ממנו אם השחזור היה טעות.

**גיבוי חיצוני** (מומלץ פעם בשבוע ולפני כל מיגרציה). שני קבצים, מבנה ונתונים:
```sh
pnpm exec wrangler d1 export 9line-db --env production --remote --no-data   --output backup-schema.sql
pnpm exec wrangler d1 export 9line-db --env production --remote --no-schema --output backup-data.sql
```
הקבצים מכילים פרטי לקוחות. שומרים אותם מוצפנים, לא ב־Git ולא בתיקייה משותפת.

**למה שני קבצים:** בדקתי את זה בתרגול. ייצוא רגיל לקובץ אחד לא משתחזר כמו שהוא. מיגרציה 0010 הוסיפה לטבלת `businesses` עמודה שמפנה ל־`categories`, והקובץ המשולב מכניס עסקים לפני שטבלת הקטגוריות קיימת (`no such table: main.categories`). עם שני קבצים, מבנה קודם ונתונים אחריו, השחזור עובר.

**תרגול שחזור:**
- **מקומי (רץ ב־CI בכל PR):** `pnpm db:drill` מהשורש. מייצא את המסד המקומי, משחזר למסד ריק בתיקייה זמנית ומשווה את מספר השורות בכל טבלה.
- **על הייצור, פעם ברבעון:** משחזרים למסד נפרד, אף פעם לא לייצור עצמו:
  ```sh
  pnpm exec wrangler d1 create 9line-restore-drill
  pnpm exec wrangler d1 execute 9line-restore-drill --remote --file backup-schema.sql
  pnpm exec wrangler d1 execute 9line-restore-drill --remote --file backup-data.sql
  pnpm exec wrangler d1 execute 9line-restore-drill --remote --command "SELECT COUNT(*) FROM bookings"
  pnpm exec wrangler d1 execute 9line-db --env production --remote --command "SELECT COUNT(*) FROM bookings"
  pnpm exec wrangler d1 delete 9line-restore-drill
  ```
  `9line-restore-drill` לא מופיע ב־`wrangler.jsonc`, ולכן `wrangler d1 execute` צריך את השם המלא שלו. מוחקים אותו בסוף, כי יש בו נתוני לקוחות.

## 5. בדיקות לפני השקה: מה נבדק

| תחום | מה בודק | איפה |
|---|---|---|
| גדלי מסך | 320 עד 1920 פיקסלים: בלי גלילה הצידה ובלי כפתורים מחוץ למסך. דף הבית, עמוד עסק, חיפוש, התחברות, הרשמה, שכחתי סיסמה, דפים משפטיים, יצירת קשר, כל מסכי בעל העסק וכל לשוניות האדמין | `e2e/widths.spec.ts` (CI) |
| מהירות | בטלפון בינוני (מעבד איטי פי 4, 150ms לכל בקשה): LCP עד 4 שניות, CLS עד 0.1, וקוד JavaScript דחוס עד 260KB בדף הבית, בעמוד עסק ובחיפוש. המספרים נכתבים ללוג של ה־CI | `e2e/performance.spec.ts` (CI) |
| גודל הקוד | המסכים של בעל העסק והאדמין נטענים בקובץ נפרד, כך שלקוח שפותח עמוד עסק מוריד 210KB דחוס במקום 271KB | `src/lib/lazyRoute.ts`, `e2e/performance.spec.ts` |
| אבטחה | הפרדה בין עסקים, נגישות לנתיבים בלי התחברות, העלאות, CSP, עוגיות `__Host-`, Origin, הגבלת קצב, השתלטות מוקדמת על מייל, HSTS | `test/security.test.ts`, `test/auth.test.ts`, `test/api.test.ts` |
| תלויות | `pnpm audit --prod`: אין חולשות ידועות במה שרץ בשרת ובדפדפן. יש 25 התראות ב־`tar` וב־`css-what`, ורק בכלי הבנייה של האפליקציה (`@capacitor/cli`, `@capacitor/assets`), שלא נארזים באפליקציה ולא רצים בשרת | נבדק ב־11.12.2026 |
| גיבוי | ייצוא ושחזור עם השוואת שורות | `scripts/backup-drill.mjs` (CI) |

## 6. מה עוד פתוח לפני שיוצאים

- **יומן Google מול חשבון אמיתי.** הבדיקות האוטומטיות מדמות את גוגל: חיבור, בחירת יומן, יצירה, הזזה וביטול של אירוע, ניסיונות חוזרים, חידוש טוקן, ביטול הרשאה וניתוק. הן לא מדברות עם גוגל האמיתי. צריך לבדוק ידנית עם חשבון אמיתי אחרי שהדומיין והסודות מוגדרים. כל עוד מסך ההסכמה במצב Testing, רק משתמשי בדיקה רשומים יכולים להתחבר, והטוקן שלהם פג אחרי 7 ימים.
- **יומן Apple (קישור מנוי).** הבדיקות האוטומטיות בודקות את הקובץ עצמו: מזהים קבועים, שעון קיץ בישראל, פרטיות כברירת מחדל, וחידוש או ביטול של הקישור. צריך לבדוק ידנית מנוי אמיתי באייפון ובמק, ושאירוע חדש מופיע אחרי הרענון של אפל. הרענון לוקח בדרך כלל בין רבע שעה לשעה.
- **מיילים** מהדומיין `mail.9line.co.il`: לאמת ב־Resend ולשלוח מייל ניסיון לג'ימייל ולאאוטלוק.
- **עורך דין** לתנאים, למדיניות הפרטיות ולהצהרת הנגישות (`LEGAL-RELEASE.md`).
- **בדיקה ידנית בטלפונים אמיתיים:** אייפון בספארי ואנדרואיד בכרום. בעיקר הוספה למסך הבית, הסרגל התחתון וקביעת תור.
