import { describe, expect, it } from 'vitest';
import { deepLinkPath, externalTarget, pushTapPath } from '../src/lib/nativeLinks';

const SITE = 'https://9line.co.il';

describe('links inside the iOS and Android apps', () => {
  for (const app of ['capacitor://localhost', 'https://localhost']) {
    it(`keeps in-app paths in the app and sends the rest out (${app})`, () => {
      expect(externalTarget('/app/calendar', false, app, SITE)).toBeNull();
      expect(externalTarget('#services', false, app, SITE)).toBeNull();
      // "Open in a new tab" for our own pages: the website, so the app keeps its place.
      expect(externalTarget('/privacy', true, app, SITE)).toBe(`${SITE}/privacy`);
      expect(externalTarget('/b/rotem?x=1#top', true, app, SITE)).toBe(`${SITE}/b/rotem?x=1#top`);
      // Other sites always open in the browser sheet.
      expect(externalTarget('https://wa.me/?text=hi', true, app, SITE)).toBe('https://wa.me/?text=hi');
      expect(externalTarget('https://instagram.com/x', false, app, SITE)).toBe('https://instagram.com/x');
      // Phone, mail and app schemes are left to the system.
      expect(externalTarget('tel:+972500000000', false, app, SITE)).toBeNull();
      expect(externalTarget('mailto:a@example.test', true, app, SITE)).toBeNull();
      expect(externalTarget('waze://?ll=1,2', false, app, SITE)).toBeNull();
    });
  }

  it('opens only our own https links as in-app pages', () => {
    expect(deepLinkPath('https://9line.co.il/reset-password#token=abc', SITE)).toBe(
      '/reset-password#token=abc',
    );
    expect(deepLinkPath('https://www.9line.co.il/app/calendar?d=1', SITE)).toBe('/app/calendar?d=1');
    expect(deepLinkPath('https://9line.co.il', SITE)).toBeNull();
    expect(deepLinkPath('https://9line.co.il:8443/app', SITE)).toBeNull();
    expect(deepLinkPath('https://9line.co.il/b/rotem', SITE)).toBeNull();
    expect(deepLinkPath('https://9line.co.il/m/example', SITE)).toBeNull();
    expect(deepLinkPath('https://9line.co.il/admin', SITE)).toBeNull();
    expect(deepLinkPath('https://9line.co.il/apply', SITE)).toBeNull();
    const preview = 'https://9line-preview.versus-magazine.workers.dev';
    expect(deepLinkPath(`${preview}/app/calendar?day=1`, preview)).toBe('/app/calendar?day=1');
    expect(deepLinkPath('https://9line.co.il/app/calendar', preview)).toBeNull();
    expect(deepLinkPath('http://9line.co.il/app', SITE)).toBeNull();
    expect(deepLinkPath('https://9line.co.il.evil.test/app', SITE)).toBeNull();
    expect(deepLinkPath('https://evil.test/app', SITE)).toBeNull();
    expect(deepLinkPath('not a url', SITE)).toBeNull();
  });
});

describe('pushTapPath', () => {
  it('opens dashboard paths the server sends, and nothing else', () => {
    expect(pushTapPath({ path: '/app/bookings?booking=b_123-x' })).toBe('/app/bookings?booking=b_123-x');
    const booking = '/app/bookings?booking=b_123-x&business=shop-2';
    expect(pushTapPath({ path: booking })).toBe(booking);
    expect(pushTapPath({ path: '/app' })).toBe('/app');
    const request = '/app?business=6f1d2c3b-aaaa-4bbb-8ccc-0123456789ab';
    expect(pushTapPath({ path: request })).toBe(request);
    for (const path of [
      '/app?business=https://x',
      '/app?business=1&next=/admin',
      'https://evil.example/app',
      '//evil.example/app',
      '/app/../admin',
      '/admin',
      '/app/bookings?booking=1&next=https://x',
      '/app/bookings?booking=1&business=https://x',
      '/app/bookings#x',
      42,
    ])
      expect(pushTapPath({ path })).toBeNull();
    expect(pushTapPath(null)).toBeNull();
    expect(pushTapPath(undefined)).toBeNull();
  });
});
