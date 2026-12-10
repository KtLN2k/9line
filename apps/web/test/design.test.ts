import { env } from 'cloudflare:workers';
import { PublicBusiness } from '@9line/shared';
import { describe, expect, it } from 'vitest';
import { Client, call, setupBusiness } from './helpers';

/** Smallest byte string the upload sniffer accepts as WebP. */
const WEBP = new Uint8Array([
  ...new TextEncoder().encode('RIFF'),
  24,
  0,
  0,
  0,
  ...new TextEncoder().encode('WEBPVP8 '),
  ...new Array(16).fill(0),
]);

async function upload(client: Client, businessId: string, qs: Record<string, string>) {
  return client.req(
    'POST',
    `/api/v1/biz/${businessId}/media?${new URLSearchParams({ alt: 'תמונה', ...qs })}`,
    undefined,
    {
      'content-type': 'image/webp',
    },
  );
}

// Client.req only sends JSON; uploads need the raw bytes.
async function rawUpload(client: Client, businessId: string, qs: Record<string, string>) {
  const headers: Record<string, string> = {
    origin: 'http://localhost',
    'cf-connecting-ip': client.ip,
    'content-type': 'image/webp',
    cookie: [...client.cookies].map(([k, v]) => `${k}=${v}`).join('; '),
  };
  return call(`/api/v1/biz/${businessId}/media?${new URLSearchParams({ alt: 'תמונה', ...qs })}`, {
    method: 'POST',
    headers,
    body: WEBP,
  });
}

async function publicPage(slug: string): Promise<PublicBusiness> {
  const res = await new Client().get(`/api/v1/public/businesses/${slug}`);
  return PublicBusiness.parse(((await res.json()) as { business: unknown }).business);
}

describe('page design: gallery limit, replace, draft and publish', () => {
  it('allows 5 gallery photos, replaces in place and keeps service photos', async () => {
    const a = await setupBusiness('design-gallery');
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) {
      const res = await rawUpload(a.client, a.businessId, { kind: 'gallery' });
      expect(res.status).toBe(201);
      ids.push(((await res.json()) as { id: string }).id);
    }
    // Sixth photo: refused by the server, whatever the client does.
    const sixth = await rawUpload(a.client, a.businessId, { kind: 'gallery' });
    expect(sixth.status).toBe(422);
    // Not an image: refused.
    expect((await upload(a.client, a.businessId, { kind: 'gallery' })).status).toBe(400);

    // A service uses the third photo; replacing it keeps the place and the service link.
    const third = ids[2] as string;
    await a.client.patch(`/api/v1/biz/${a.businessId}/services/${a.serviceId}`, {
      name: 'תספורת',
      durationMinutes: 60,
      priceAgorot: 8000,
      imageMediaId: third,
    });
    const rep = await rawUpload(a.client, a.businessId, { kind: 'gallery', replace: third });
    expect(rep.status).toBe(201);
    const newId = ((await rep.json()) as { id: string }).id;
    const page = await publicPage(a.slug);
    expect(page.gallery.map((g) => g.id)).toEqual([ids[0], ids[1], newId, ids[3], ids[4]]);
    expect(page.services[0]?.image?.id).toBe(newId);
  });

  it('saves a draft without changing the public page, then publishes it', async () => {
    const a = await setupBusiness('design-draft');
    const ids: string[] = [];
    for (let i = 0; i < 3; i++) {
      const res = await rawUpload(a.client, a.businessId, { kind: 'gallery' });
      ids.push(((await res.json()) as { id: string }).id);
    }
    const design = {
      theme: { accent: '#1F5F4A', font: 'rubik', logoStyle: 'round' },
      gallery: [ids[2], ids[0]],
    };
    expect((await a.client.put(`/api/v1/biz/${a.businessId}/page-design/draft`, design)).status).toBe(200);
    const got = (await (await a.client.get(`/api/v1/biz/${a.businessId}/page-design`)).json()) as {
      draft: { theme: { accent: string } };
      published: { theme: { accent: string | null }; gallery: string[] };
    };
    expect(got.draft.theme.accent).toBe('#1f5f4a');
    expect(got.published.theme.accent).toBeNull();
    // The public page is unchanged by a draft.
    let page = await publicPage(a.slug);
    expect(page.theme.accent).toBeNull();
    expect(page.gallery).toHaveLength(3);

    expect((await a.client.post(`/api/v1/biz/${a.businessId}/page-design/publish`, design)).status).toBe(200);
    page = await publicPage(a.slug);
    expect(page.theme).toEqual({ accent: '#1f5f4a', font: 'rubik', logoStyle: 'round' });
    expect(page.gallery.map((g) => g.id)).toEqual([ids[2], ids[0]]);
    // Hidden, not deleted.
    const hidden = await env.DB.prepare('SELECT shown FROM media WHERE id = ?1')
      .bind(ids[1])
      .first<{ shown: number }>();
    expect(hidden?.shown).toBe(0);
    const after = (await (await a.client.get(`/api/v1/biz/${a.businessId}/page-design`)).json()) as {
      draft: unknown;
    };
    expect(after.draft).toBeNull();
  });

  it('replacing a photo at the 5-photo limit keeps the saved draft, its order and other edits', async () => {
    const a = await setupBusiness('design-replace-draft');
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) {
      const res = await rawUpload(a.client, a.businessId, { kind: 'gallery' });
      ids.push(((await res.json()) as { id: string }).id);
    }
    const [p0, p1, p2, p3, p4] = ids as [string, string, string, string, string];
    // A draft with a new colour and a custom order of all five photos.
    const theme = { accent: '#1F5F4A', font: 'rubik', logoStyle: 'round' };
    const draft = { theme, gallery: [p4, p2, p0, p1, p3] };
    expect((await a.client.put(`/api/v1/biz/${a.businessId}/page-design/draft`, draft)).status).toBe(200);

    // Replace the second photo in the draft's order: allowed even though five already exist.
    const rep = await rawUpload(a.client, a.businessId, { kind: 'gallery', replace: p2 });
    expect(rep.status).toBe(201);
    const fresh = ((await rep.json()) as { id: string }).id;
    expect(fresh).not.toBe(p2);

    type DesignState = {
      draft: { theme: { accent: string; font: string }; gallery: string[] } | null;
      published: { gallery: string[] };
    };
    const got = (await (await a.client.get(`/api/v1/biz/${a.businessId}/page-design`)).json()) as DesignState;
    // The new photo takes the old one's place in the draft; nothing else changed.
    expect(got.draft?.gallery).toEqual([p4, fresh, p0, p1, p3]);
    expect(got.draft?.theme.accent).toBe('#1f5f4a');
    expect(got.draft?.theme.font).toBe('rubik');
    // …and in the live page's order.
    expect(got.published.gallery).toEqual([p0, p1, fresh, p3, p4]);

    // The editor's state (old id swapped for the new one) saves and publishes.
    const next = { theme, gallery: [p4, fresh, p0, p1, p3] };
    expect((await a.client.put(`/api/v1/biz/${a.businessId}/page-design/draft`, next)).status).toBe(200);
    // The stale id is refused, as before: it no longer exists.
    expect(
      (await a.client.put(`/api/v1/biz/${a.businessId}/page-design/draft`, { theme, gallery: [p4, p2] }))
        .status,
    ).toBe(400);
    expect((await a.client.post(`/api/v1/biz/${a.businessId}/page-design/publish`, next)).status).toBe(200);
    const page = await publicPage(a.slug);
    expect(page.gallery.map((g) => g.id)).toEqual([p4, fresh, p0, p1, p3]);
    expect(page.theme.accent).toBe('#1f5f4a');
    // After a reload the editor starts from the published page.
    const reloaded = (await (
      await a.client.get(`/api/v1/biz/${a.businessId}/page-design`)
    ).json()) as DesignState;
    expect(reloaded.draft).toBeNull();
    expect(reloaded.published.gallery).toEqual([p4, fresh, p0, p1, p3]);
  });

  it('rejects invalid colours, fonts and other businesses’ photos', async () => {
    const a = await setupBusiness('design-guard-a');
    const b = await setupBusiness('design-guard-b');
    const foreign = (
      (await (await rawUpload(b.client, b.businessId, { kind: 'gallery' })).json()) as { id: string }
    ).id;
    const put = (design: unknown) => a.client.put(`/api/v1/biz/${a.businessId}/page-design/draft`, design);
    const theme = { accent: null, font: null, logoStyle: 'horizontal' };
    expect((await put({ theme: { ...theme, accent: 'red' }, gallery: [] })).status).toBe(400);
    expect((await put({ theme: { ...theme, font: 'comic-sans' }, gallery: [] })).status).toBe(400);
    expect((await put({ theme, gallery: [foreign] })).status).toBe(400);
    expect(
      (await a.client.post(`/api/v1/biz/${a.businessId}/page-design/publish`, { theme, gallery: [foreign] }))
        .status,
    ).toBe(400);
    // Nobody else can read or change this business's design.
    expect((await b.client.get(`/api/v1/biz/${a.businessId}/page-design`)).status).toBe(404);
    expect(
      (await b.client.put(`/api/v1/biz/${a.businessId}/page-design/draft`, { theme, gallery: [] })).status,
    ).toBe(404);
  });

  it('older businesses with more than 5 photos keep them all and choose which are shown', async () => {
    const a = await setupBusiness('design-legacy');
    const now = Date.now();
    for (let i = 0; i < 7; i++) {
      await env.DB.prepare(
        `INSERT INTO media (id, business_id, kind, r2_key, mime_type, byte_size, alt_he, sort_order, created_at)
         VALUES (?1, ?2, 'gallery', ?3, 'image/webp', 10, 'תמונה', ?4, ?5)`,
      )
        .bind(`legacy-${i}`, a.businessId, `d1:legacy-${i}`, i, now)
        .run();
    }
    let page = await publicPage(a.slug);
    expect(page.gallery.map((g) => g.id)).toEqual([
      'legacy-0',
      'legacy-1',
      'legacy-2',
      'legacy-3',
      'legacy-4',
    ]);
    const theme = { accent: null, font: null, logoStyle: 'horizontal' };
    const six = ['legacy-6', 'legacy-5', 'legacy-4', 'legacy-3', 'legacy-2', 'legacy-1'];
    expect(
      (await a.client.post(`/api/v1/biz/${a.businessId}/page-design/publish`, { theme, gallery: six }))
        .status,
    ).toBe(400);
    await a.client.post(`/api/v1/biz/${a.businessId}/page-design/publish`, {
      theme,
      gallery: six.slice(0, 2),
    });
    page = await publicPage(a.slug);
    expect(page.gallery.map((g) => g.id)).toEqual(['legacy-6', 'legacy-5']);
    const count = await env.DB.prepare(`SELECT COUNT(*) AS n FROM media WHERE business_id = ?1`)
      .bind(a.businessId)
      .first<{ n: number }>();
    expect(count?.n).toBe(7);
  });
});
