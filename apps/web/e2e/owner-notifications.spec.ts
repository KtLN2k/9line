import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { expect, test } from '@playwright/test';

// Run the shipped service worker with synthetic events and no external push service.
test('owner pushes open the right business even with no dashboard open', async ({ isMobile }) => {
  test.skip(!!isMobile, 'same worker on both platforms');
  const handlers = new Map<string, (event: object) => void>();
  const shown: { title: string; data: { path: string } }[] = [];
  const opened: string[] = [];
  const source = readFileSync('public/sw.js', 'utf8');
  const publicMessages: unknown[] = [];
  const ownerMessages: unknown[] = [];
  const tabs = [
    {
      url: 'https://example.test/b/studio',
      focus: async () => {},
      postMessage: (m: unknown) => publicMessages.push(m),
    },
  ];
  runInNewContext(source, {
    URL,
    self: {
      location: { origin: 'https://example.test' },
      addEventListener: (name: string, cb: (e: object) => void) => handlers.set(name, cb),
      registration: {
        showNotification: async (title: string, opts: { data: { path: string } }) =>
          shown.push({ title, data: opts.data }),
      },
      clients: { matchAll: async () => tabs, openWindow: async (path: string) => opened.push(path) },
    },
  });
  async function dispatch(name: string, event: object) {
    let work: Promise<void> | undefined;
    handlers.get(name)?.({
      ...event,
      waitUntil: (p: Promise<void>) => {
        work = p;
      },
    });
    expect(work).toBeDefined();
    await work;
  }
  const path = '/app?business=salon';
  await dispatch('push', { data: { json: () => ({ title: 'בקשה לתור', path }) } });
  expect(shown).toEqual([{ title: 'בקשה לתור', data: { path } }]);
  await dispatch('notificationclick', { notification: { ...shown[0], close: () => {} } });
  expect(opened).toEqual([path]);
  await dispatch('notificationclick', {
    notification: { data: { path: 'https://example.org/' }, close: () => {} },
  });
  expect(opened).toEqual([path, '/app']);
  tabs.push({
    url: 'https://example.test/app',
    focus: async () => {},
    postMessage: (m: unknown) => ownerMessages.push(m),
  });
  const booking = '/app/bookings?booking=xyz&business=salon';
  await dispatch('push', { data: { json: () => ({ path: booking }) } });
  await dispatch('notificationclick', { notification: { ...shown[1], close: () => {} } });
  expect(ownerMessages).toEqual([
    { type: '9line-push', path: booking },
    { type: '9line-push-open', path: booking },
  ]);
  expect(publicMessages).toEqual([]);
});
