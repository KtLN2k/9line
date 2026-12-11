import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { maskEmail, signupSignals } from '../worker/lib/signup-signals';
import { Client, call, setupBusiness } from './helpers';

async function makeAdmin(email: string) {
  await env.DB.prepare('UPDATE users SET is_super_admin = 1 WHERE email = ?1').bind(email).run();
}
const setSearch = (on: boolean) =>
  env.DB.prepare(`UPDATE feature_flags SET enabled = ?1 WHERE key = 'customer_search'`)
    .bind(on ? 1 : 0)
    .run();

async function details(client: Client, businessId: string, extra: Record<string, unknown>) {
  return client.patch(`/api/v1/biz/${businessId}/details`, {
    name: 'מספרת החיפוש',
    category: 'barber',
    phone: '050-1234567',
    ...extra,
  });
}

describe('search', () => {
  it('is off by default: taxonomy says so and results answer 404', async () => {
    const tax = (await (await call('/api/v1/public/taxonomy')).json()) as {
      enabled: boolean;
      categories: { key: string }[];
      serviceTypes: { key: string; categoryKey: string }[];
      areas: { key: string }[];
    };
    expect(tax.enabled).toBe(false);
    expect(tax.categories.map((c) => c.key)).toContain('barber');
    expect(tax.serviceTypes.find((t) => t.key === 'mens_cut')?.categoryKey).toBe('barber');
    expect(tax.areas.map((a) => a.key)).toContain('tel_aviv');
    expect((await call('/api/v1/public/search?category=barber')).status).toBe(404);
  });

  it('finds published businesses by category, area and service type, and respects opting out', async () => {
    const a = await setupBusiness('search-a');
    const b = await setupBusiness('search-b');
    expect((await details(a.client, a.businessId, { area: 'tel_aviv', searchListed: true })).status).toBe(
      200,
    );
    expect((await details(b.client, b.businessId, { area: 'haifa' })).status).toBe(200);
    // Tag A's service as a men's haircut.
    const svc = (await (await a.client.get(`/api/v1/biz/${a.businessId}/services`)).json()) as {
      services: { id: string }[];
    };
    const serviceId = svc.services[0]?.id ?? '';
    expect(
      (
        await a.client.patch(`/api/v1/biz/${a.businessId}/services/${serviceId}`, {
          name: 'תספורת',
          durationMinutes: 30,
          priceAgorot: 5000,
          serviceTypeKey: 'mens_cut',
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await a.client.patch(`/api/v1/biz/${a.businessId}/services/${serviceId}`, {
          name: 'תספורת',
          durationMinutes: 30,
          priceAgorot: 5000,
          serviceTypeKey: 'no_such_type',
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await a.client.patch(`/api/v1/biz/${a.businessId}/services/${serviceId}`, {
          name: 'תספורת',
          durationMinutes: 30,
          priceAgorot: 5000,
          serviceTypeKey: 'manicure',
        })
      ).status,
    ).toBe(400);
    await env.DB.prepare('UPDATE businesses SET booking_enabled = 1 WHERE id IN (?1, ?2)')
      .bind(a.businessId, b.businessId)
      .run();
    await setSearch(true);

    const find = async (q: string) =>
      (
        (await (await call(`/api/v1/public/search?${q}`)).json()) as {
          businesses: { slug: string; area: string }[];
        }
      ).businesses;
    const all = await find('category=barber');
    expect(all.map((x) => x.slug)).toEqual(['search-a']);
    expect(all.some((x) => x.slug === 'demo-barber')).toBe(false);
    expect((await details(b.client, b.businessId, { searchListed: true })).status).toBe(200);
    expect((await find('category=barber')).map((x) => x.slug)).toEqual(
      expect.arrayContaining(['search-a', 'search-b']),
    );
    expect((await find('category=barber&area=tel_aviv')).map((x) => x.slug)).toContain('search-a');
    expect((await find('category=barber&area=tel_aviv')).map((x) => x.slug)).not.toContain('search-b');
    expect((await find('category=barber&serviceType=mens_cut')).map((x) => x.slug)).toEqual(['search-a']);
    await env.DB.prepare("UPDATE service_types SET is_active = 0 WHERE key = 'mens_cut'").run();
    expect(await find('category=barber&serviceType=mens_cut')).toEqual([]);
    await env.DB.prepare("UPDATE service_types SET is_active = 1 WHERE key = 'mens_cut'").run();
    expect((await find('category=nails')).length).toBe(0);
    expect((await call('/api/v1/public/search?category=barber&area=moon')).status).toBe(400);

    // Owner opts out.
    expect((await details(a.client, a.businessId, { searchListed: false })).status).toBe(200);
    expect((await find('category=barber')).map((x) => x.slug)).not.toContain('search-a');
    // Area kept when omitted.
    const owner = (await (await a.client.get(`/api/v1/biz/${a.businessId}`)).json()) as {
      business: { area: string; searchListed: boolean };
    };
    expect(owner.business).toMatchObject({ area: 'tel_aviv', searchListed: false });
    await setSearch(false);
  });

  it('takes suggestions without contact details, with a honeypot and checks', async () => {
    const visitor = new Client();
    expect(
      (await visitor.post('/api/v1/public/suggestions', { kind: 'category', label: 'קעקועים' })).status,
    ).toBe(201);
    expect(
      (await visitor.post('/api/v1/public/suggestions', { kind: 'service_type', label: 'קרטין' })).status,
    ).toBe(400);
    expect(
      (
        await visitor.post('/api/v1/public/suggestions', {
          kind: 'category',
          label: 'ספאם',
          website: 'http://x',
        })
      ).status,
    ).toBe(400);
    const row = await env.DB.prepare(
      `SELECT source, user_id FROM taxonomy_suggestions WHERE label = 'קעקועים'`,
    ).first<{ source: string; user_id: string | null }>();
    expect(row).toEqual({ source: 'visitor', user_id: null });
  });
});

describe('admin tools', () => {
  it('manages the search switch, categories, service types and suggestions', async () => {
    const { client, email, businessId } = await setupBusiness('admin-tax');
    expect((await client.post('/api/v1/admin/search', { enabled: true })).status).toBe(403);
    await makeAdmin(email);

    expect((await client.post('/api/v1/admin/search', { enabled: true })).status).toBe(200);
    expect(((await (await client.get('/api/v1/admin/search')).json()) as { enabled: boolean }).enabled).toBe(
      true,
    );
    expect((await client.post('/api/v1/admin/search', { enabled: false })).status).toBe(200);

    // A new category, then a business listed under it (stored as 'other').
    let res = await client.post('/api/v1/admin/categories', { label: 'קעקועים ופירסינג' });
    expect(res.status).toBe(201);
    const { key } = (await res.json()) as { key: string };
    expect((await client.post('/api/v1/admin/categories', { label: 'קעקועים ופירסינג' })).status).toBe(409);
    res = await details(client, businessId, { category: 'other', categoryKey: key });
    expect(res.status).toBe(200);
    const stored = await env.DB.prepare('SELECT category, category_key FROM businesses WHERE id = ?1')
      .bind(businessId)
      .first();
    expect(stored).toEqual({ category: 'other', category_key: key });
    expect((await details(client, businessId, { category: 'other' })).status).toBe(200);
    const page = (await (await call('/api/v1/public/businesses/admin-tax')).json()) as {
      business: { categoryLabel: string | null };
    };
    expect(page.business.categoryLabel).toBe('קעקועים ופירסינג');
    expect((await details(client, businessId, { category: 'other', categoryKey: 'c_nope' })).status).toBe(
      400,
    );

    // Service types.
    res = await client.post('/api/v1/admin/service-types', { categoryKey: key, label: 'קעקוע קטן' });
    expect(res.status).toBe(201);
    const typeKey = ((await res.json()) as { key: string }).key;
    expect(
      (await client.patch(`/api/v1/admin/service-types/${typeKey}`, { label: 'קעקוע', isActive: false }))
        .status,
    ).toBe(200);
    const types = (await (await client.get('/api/v1/admin/service-types')).json()) as {
      serviceTypes: { key: string; label: string; isActive: number }[];
    };
    expect(types.serviceTypes.find((t) => t.key === typeKey)).toMatchObject({ label: 'קעקוע', isActive: 0 });

    // A suggestion accepted into a new service type.
    await new Client().post('/api/v1/public/suggestions', {
      kind: 'service_type',
      categoryKey: 'nails',
      label: 'ציפורניים אקריליק',
    });
    const list = (await (await client.get('/api/v1/admin/suggestions')).json()) as {
      suggestions: { id: string; label: string; status: string }[];
    };
    const sug = list.suggestions.find((x) => x.label === 'ציפורניים אקריליק');
    expect(sug?.status).toBe('open');
    res = await client.post(`/api/v1/admin/suggestions/${sug?.id}`, {
      status: 'accepted',
      create: true,
      label: 'אקריליק',
    });
    expect(res.status).toBe(200);
    const created = await env.DB.prepare(
      `SELECT category_key FROM service_types WHERE label_he = 'אקריליק'`,
    ).first();
    expect(created).toEqual({ category_key: 'nails' });
    expect((await client.post(`/api/v1/admin/suggestions/${sug?.id}`, { status: 'dismissed' })).status).toBe(
      404,
    );
  });

  it('lists new signups with masked emails and hints, and can block and unblock an account', async () => {
    const admin = await setupBusiness('admin-signups');
    await makeAdmin(admin.email);
    const bot = await setupBusiness('bot-signup');
    const visitor = new Client();
    const forgot = await visitor.post('/api/v1/auth/forgot', { email: bot.email });
    const { devLink } = (await forgot.json()) as { devLink: string };
    const token = new URLSearchParams(new URL(devLink).hash.slice(1)).get('token');
    expect(token).toBeTruthy();
    const list = (await (await admin.client.get('/api/v1/admin/signups')).json()) as {
      signups: { id: string; email: string; businesses: { slug: string }[]; signals: string[] }[];
    };
    const row = list.signups.find((s) => s.businesses.some((b) => b.slug === 'bot-signup'));
    expect(row).toBeTruthy();
    expect(row?.email).toMatch(/^.•••@/);
    expect(JSON.stringify(list)).not.toContain(bot.email);

    const id = row?.id ?? '';
    expect((await admin.client.post(`/api/v1/admin/users/${id}/block`, { reason: 'ab' })).status).toBe(400);
    expect((await admin.client.post(`/api/v1/admin/users/${id}/block`, { reason: 'בוט ספאם' })).status).toBe(
      200,
    );
    // Signed out at once, and the business is suspended.
    expect((await bot.client.get(`/api/v1/biz/${bot.businessId}`)).status).toBe(401);
    expect(
      (await visitor.post('/api/v1/auth/reset', { token, password: 'reset-password-test' })).status,
    ).toBe(422);
    expect(
      (await visitor.post('/api/v1/auth/login', { email: bot.email, password: 'correct-horse-battery' }))
        .status,
    ).toBe(401);
    const biz = await env.DB.prepare('SELECT status FROM businesses WHERE id = ?1')
      .bind(bot.businessId)
      .first();
    expect(biz).toEqual({ status: 'suspended' });
    // Never yourself.
    const self = list.signups.find((s) => s.businesses.some((b) => b.slug === 'admin-signups'));
    expect(
      (await admin.client.post(`/api/v1/admin/users/${self?.id}/block`, { reason: 'test test' })).status,
    ).toBe(422);
    expect((await admin.client.post(`/api/v1/admin/users/${id}/unblock`)).status).toBe(200);
    expect(
      (await visitor.post('/api/v1/auth/login', { email: bot.email, password: 'correct-horse-battery' }))
        .status,
    ).toBe(200);
    await env.DB.prepare('UPDATE users SET deleted_at = ?2 WHERE id = ?1').bind(id, Date.now()).run();
    expect((await admin.client.post(`/api/v1/admin/users/${id}/unblock`)).status).toBe(404);
  });

  it('flags signup hints', () => {
    const now = Date.now();
    const base = {
      emailVerified: false,
      providers: ['email'],
      createdAt: now - 3 * 86_400_000,
      businesses: [],
    };
    const burst = Array.from({ length: 5 }, (_, i) => ({
      ...base,
      id: `u${i}`,
      email: `x${i}@spam.example`,
    }));
    expect(signupSignals(burst[0] as never, burst as never, now)).toEqual(
      expect.arrayContaining(['unverified_email', 'domain_burst', 'no_business']),
    );
    const temp = {
      ...base,
      id: 't',
      email: 'a@yopmail.com',
      emailVerified: true,
      businesses: [{ name: 'www.cheap.ru', services: 0 }],
    };
    expect(signupSignals(temp as never, [temp] as never, now)).toEqual(
      expect.arrayContaining(['disposable_email', 'no_services', 'link_in_name']),
    );
    const fine = {
      ...base,
      id: 'f',
      email: 'a@gmail.com',
      providers: ['google'],
      businesses: [{ name: 'מספרה', services: 3 }],
    };
    expect(signupSignals(fine as never, [fine] as never, now)).toEqual([]);
    expect(maskEmail('dana@Gmail.com')).toBe('d•••@gmail.com');
  });
});
