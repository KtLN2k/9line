# 9line — Wireframes (original, low-fidelity)

RTL: the right edge of each box is the *start* side. `[■]` = primary (orange) action, `[ ]` = secondary.
Separate mobile and desktop compositions; mobile is never a shrunk desktop.

## 1. Landing `/`
Desktop ≥1024
```
┌──────────────────────────────────────────────────────────────────────────┐
│ [פתיחת עסק בחינם■] התחברות   שאלות נפוצות  יתרונות  איך זה עובד     9line. │
├──────────────────────────────────────────────────────────────────────────┤
│  ┌──────────────┐                                                       │
│  │ phone mockup │        העסק שלך.                                       │
│  │ (real booking│        הזמן שלך.                    ← display 88px      │
│  │  components) │        עמוד עסקי, יומן ותורים אונליין. חינם, ללא הגבלה.  │
│  └──────────────┘        [פתיחת עסק בחינם■]  לראות עמוד לדוגמה ←          │
├──────────────────────────────────────────────────────────────────────────┤
│  ללא התקנת אפליקציה │ עמוד אישי │ תורים ללא הגבלה │ ₪0 בחודש   (dark strip) │
├──────────────────────────────────────────────────────────────────────────┤
│  איך זה עובד   01 פותחים עסק — 02 מגדירים שירותים וזמינות — 03 משתפים קישור │
├──────────────────────────────────────────────────────────────────────────┤
│  [owner calendar mockup]                [mobile booking mockup]   short copy│
├──────────────────────────────────────────────────────────────────────────┤
│  שאלות נפוצות  (5 <details> accordions)           │  CTA block [■]        │
├──────────────────────────────────────────────────────────────────────────┤
│ footer: פרטיות · תנאים · נגישות · צור קשר                         9line.   │
└──────────────────────────────────────────────────────────────────────────┘
```
Mobile 320–767
```
┌───────────────────────┐
│ [≡]            9line. │   compact header, menu = sheet
├───────────────────────┤
│ העסק שלך.             │
│ הזמן שלך.             │
│ subtitle              │
│ [פתיחת עסק בחינם ■]   │  full-width, visible without scrolling at 375×667
│ לראות עמוד לדוגמה     │
├───────────────────────┤
│ value strip 2×2       │
│ steps (vertical)      │
│ booking mockup        │
│ FAQ accordions        │
│ CTA + footer          │
└───────────────────────┘
```

## 2. Public business page `/b/:slug`
Desktop
```
┌──────────────────────────────────────────────────────────────────────────┐
│ ┌──────────────────────────┐ ┌────────────────────────────────────────┐ │
│ │ BOOKING PANEL (sticky    │ │ cover image 16:9 (radius 20)           │ │
│ │ only if shorter than vp) │ │ [logo] Business name                   │ │
│ │ choose service           │ │ category · address · open now          │ │
│ │  ○ Haircut   45′  ₪90    │ │ description                            │ │
│ │  ○ Beard     20′  ₪50    │ │ hours table · navigate · call · social │ │
│ │ [קביעת תור ■]            │ │ gallery grid                           │ │
│ └──────────────────────────┘ │ ┌ ממומן ─────────────────────────────┐ │ │
│                              │ │ (Stage 6, off by default)          │ │ │
│                              │ └────────────────────────────────────┘ │ │
│                              └────────────────────────────────────────┘ │
│ footer: Powered by 9line.                                                │
└──────────────────────────────────────────────────────────────────────────┘
```
Mobile
```
┌───────────────────────┐
│ cover (compact 3:2)   │
│ [logo] name, category │
│ address · hours · ☎   │
│ services list         │
│ hours / gallery       │
│ (ad slot, far from CTA)│
├───────────────────────┤
│ [קביעת תור ■]  safe-area│  fixed bottom CTA
└───────────────────────┘
```

## 3. Booking flow `/b/:slug/book` (mobile first; desktop = same steps inside the side panel)
```
step 1 service      step 2 staff         step 3 date/time            step 4 details        step 5 summary
┌────────────┐     ┌────────────┐      ┌──────────────────────┐   ┌──────────────┐     ┌──────────────┐
│← back  1/5 │     │← back  2/5 │      │← back  3/5           │   │← back  4/5   │     │← back  5/5   │
│ Haircut ₪90│     │ כל עובד פנוי│      │ < Sun Mon Tue Wed … >│   │ שם  [      ] │     │ service/time │
│  45 min  ○ │     │ Dana      ○│      │ today marked; closed │   │ טלפון[ ltr ] │     │ staff, price │
│ Beard  ₪50 │     │ Avi       ○│      │ days disabled+label  │   │ ☐ מדיניות    │     │ policy       │
│            │     │            │      │ 09:00 09:15 09:30 …  │   │              │     │ [אישור ■]    │
│ [המשך ■]   │     │ [המשך ■]   │      │ [המשך ■]             │   │ [המשך ■]     │     │ single submit│
└────────────┘     └────────────┘      └──────────────────────┘   └──────────────┘     └──────────────┘
409 → inline alert on step 3, keeps step-4 data.   success → confirmation #, ICS, Google link, manage link.
```

## 4. Owner app `/app`
Desktop (sidebar on the right = start side)
```
┌───────────────────────────────────────────────────────────┬──────────────┐
│ toolbar: [תור חדש ■]  היום  < >  יום|שבוע|חודש  staff ▾  │ 9line.       │
├───────────────────────────────────────────────────────────┤ היום         │
│ time grid / agenda                                        │ יומן         │
│ 09:00 ┌────────────┐                                      │ תורים        │
│ 09:30 │ Haircut     │                                      │ שירותים      │
│ 10:00 └────────────┘                                      │ לקוחות       │
│                                                           │ צוות         │
│                                                           │ זמינות       │
│                                                           │ עמוד העסק    │
│                                                           │ הגדרות       │
└───────────────────────────────────────────────────────────┴──────────────┘
```
Mobile
```
┌───────────────────────┐
│ 9line.   business ▾   │
│ Sun Mon Tue Wed Thu … │  horizontal day strip
│ 09:00 Haircut · Dana ✔│  agenda cards: time, service, customer, status icon+text
│ 10:00 …               │
│                 [+ ■] │  add FAB above nav
├───────────────────────┤
│ היום יומן תורים לקוחות עוד │ bottom nav (5), safe-area
└───────────────────────┘
```

## 5. Onboarding `/onboarding` (Stage 2)
Progress bar 1–6 at top; each step autosaves; "דלג" on images; final step shows mobile + desktop preview and
`[פרסום העמוד ■]`, then share card with link (LTR), copy button, QR, WhatsApp share link.

## 6. Manage booking `/booking/:token` (Stage 3)
Summary card; `[שינוי מועד]` opens step 3 in place; `[ביטול תור]` with confirm dialog; outside the window
→ explanation + business phone. Expired/invalid token → clear message, no data leaked.
