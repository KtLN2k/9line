import { randomBytes } from 'node:crypto';

const origin = 'http://localhost:5173';
const stage = process.argv[2] ?? 'design';
if (!['new', 'design', 'dashboard'].includes(stage)) {
  console.error('Usage: node scripts/seed-owner-demo.mjs [new|design|dashboard]');
  process.exit(1);
}

const suffix = randomBytes(4).toString('hex');
const email = `owner-demo-${suffix}@example.test`;
const password = `demo-${randomBytes(12).toString('hex')}`;
let cookie;

async function request(path, method, json) {
  const response = await fetch(`${origin}/api/v1${path}`, {
    method,
    redirect: 'error',
    headers: {
      origin,
      'content-type': 'application/json',
      ...(cookie ? { cookie } : {}),
    },
    body: json === undefined ? undefined : JSON.stringify(json),
  });
  // A local dev Worker uses this cookie. Refuse to seed any business on a different environment.
  const localSession = response.headers.getSetCookie().find((entry) => entry.startsWith('nl_session='));
  if (localSession) cookie = localSession.split(';')[0];
  if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${await response.text()}`);
  return response.json();
}

await request('/auth/register', 'POST', { email, password, name: 'נועה · בעלת עסק לדוגמה' });
if (!cookie) throw new Error('Expected a local development session. Run pnpm dev with local D1.');
let publicPage;
if (stage !== 'new') {
  const { id } = await request('/biz', 'POST', {
    name: 'סטודיו נועה · עסק לדוגמה',
    category: 'nails',
    city: 'תל אביב',
    description: 'נתוני הדגמה מקומיים. הסטודיו והשירותים אינם עסק אמיתי.',
  });
  const base = `/biz/${id}`;
  const { id: gel } = await request(`${base}/services`, 'POST', {
    name: 'לק ג׳ל',
    durationMinutes: 45,
    priceAgorot: 12000,
    combinable: true,
  });
  const { id: manicure } = await request(`${base}/services`, 'POST', {
    name: 'מניקור',
    durationMinutes: 30,
    priceAgorot: 8000,
    combinable: true,
  });
  await request(`${base}/hours`, 'PUT', {
    hours: Array.from({ length: 7 }, (_, weekday) => ({ weekday, startMinute: 540, endMinute: 1080 })),
  });
  await request(`${base}/onboarding-step`, 'POST', { step: 3 });
  if (stage === 'dashboard') {
    await request(`${base}/onboarding-step`, 'POST', { step: 4, accent: '#b0285c' });
    const { slug } = await request(`${base}/publish`, 'POST', { slug: `demo-owner-${suffix}` });
    publicPage = `${origin}/b/${slug}`;
    const tick = 5 * 60_000;
    const next = Math.ceil(Date.now() / tick) * tick + 2 * tick;
    for (const [index, serviceId] of [gel, manicure, gel].entries()) {
      await request(`${base}/bookings`, 'POST', {
        name: ['לקוחה לדוגמה א׳', 'לקוחה לדוגמה ב׳', 'לקוחה לדוגמה ג׳'][index],
        phone: `050000000${index}`,
        serviceId,
        startsAt: next + index * 60 * 60_000,
        allowOutsideHours: true,
      });
    }
  }
}
await request('/auth/logout', 'POST', {});
console.log(`Local demo · ${stage}\nOpen: ${origin}/login\nEmail: ${email}\nPassword: ${password}`);
if (publicPage) console.log(`Public demo page (local only): ${publicPage}`);
