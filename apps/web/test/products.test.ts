import { PublicBusiness } from '@9line/shared';
import { expect, it } from 'vitest';
import { Client, localDatePlus, setupBusiness } from './helpers';

it('keeps products separate from services, private when hidden and scoped to one business', async () => {
  const a = await setupBusiness('catalog-test');
  const b = await setupBusiness('other-shop');
  const url = `/api/v1/biz/${a.businessId}/products`;
  const publicUrl = `/api/v1/public/businesses/${a.slug}`;
  const viewer = new Client();
  const read = async () =>
    PublicBusiness.parse(((await (await viewer.get(publicUrl)).json()) as { business: unknown }).business);
  const item = { name: 'שמן לזקן', priceAgorot: 4990, description: '30 מ״ל' };
  expect((await viewer.post(url, item)).status).toBe(401);
  for (const invalid of [
    { name: ' ' },
    { priceAgorot: -1 },
    { priceAgorot: 0.25 },
    { photo: btoa('not an image') },
  ]) {
    expect((await a.client.post(url, { ...item, ...invalid })).status).toBe(400);
  }
  const result = await a.client.post(url, {
    ...item,
    photo: 'UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA',
  });
  expect(result.status).toBe(201);
  const { id } = (await result.json()) as { id: string };
  const photo = `/api/v1/product-photo/${id}`;
  const page = await read();
  expect(page.products).toMatchObject([{ id, ...item }]);
  expect(page.services.map((s) => s.id)).toEqual([a.serviceId]);
  expect((await viewer.get(photo)).headers.get('content-type')).toBe('image/webp');
  expect(
    (await viewer.get(`${publicUrl}/availability?serviceId=${id}&from=${localDatePlus(1)}&days=1`)).ok,
  ).toBe(false);
  expect((await b.client.del(`/api/v1/biz/${b.businessId}/products/${id}`)).status).toBe(404);
  expect((await b.client.patch(`${url}/${id}`, item)).ok).toBe(false);
  expect((await a.client.patch(`${url}/${id}`, { ...item, shown: false })).ok).toBe(true);
  expect((await read()).products).toEqual([]);
  expect((await viewer.get(photo)).status).toBe(404);
  expect((await a.client.get(photo)).status).toBe(200);
  expect(
    (await a.client.patch(`${url}/${id}`, { ...item, priceAgorot: 5000, photo: null, shown: true })).ok,
  ).toBe(true);
  expect((await read()).products).toMatchObject([{ priceAgorot: 5000, photoVersion: null }]);
  expect((await a.client.get(photo)).status).toBe(404);
  expect((await a.client.del(`${url}/${id}`)).ok).toBe(true);
  expect((await read()).products).toEqual([]);
});
