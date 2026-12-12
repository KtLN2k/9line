import type { IntegrationsStatus } from '@9line/shared';
import { describe, expect, it } from 'vitest';
import { bookingIcsPath, calendarOffer, isAppleDevice } from '../src/lib/calendarOffer';

function status(google: IntegrationsStatus['google']['state'], feedActive = false): IntegrationsStatus {
  return {
    google: {
      state: google,
      error: null,
      accountEmail: null,
      calendarName: null,
      lastSyncedAt: null,
      pending: 0,
      canChoose: true,
      canCreate: true,
    },
    feed: { active: feedActive, createdAt: null, lastFetchedAt: null, includeDetails: false },
    email: { configured: false },
  };
}

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1';
const IPAD_DESKTOP_MODE =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15';
const ANDROID =
  'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';
const WINDOWS =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

describe('calendar shortcuts', () => {
  it('recognises iPhone, iPad and Mac, and nothing else', () => {
    expect(isAppleDevice(IPHONE)).toBe(true);
    expect(isAppleDevice(IPAD_DESKTOP_MODE, 5)).toBe(true);
    expect(isAppleDevice(IPAD_DESKTOP_MODE, 0)).toBe(true);
    expect(isAppleDevice(ANDROID, 5)).toBe(false);
    expect(isAppleDevice(WINDOWS)).toBe(false);
  });

  it('offers the owner a calendar only while none receives the bookings', () => {
    expect(calendarOffer(status('disconnected'), false)).toEqual({
      show: true,
      google: true,
      apple: true,
      first: 'google',
    });
    // On iPhone the Apple calendar comes first.
    expect(calendarOffer(status('disconnected'), true).first).toBe('apple');
    // Halfway through Google (no calendar chosen yet) still shows, pointing at the last step.
    expect(calendarOffer(status('needs_calendar'), false)).toMatchObject({ show: true, google: true });
    // Without Google credentials on the server, only Apple is offered.
    expect(calendarOffer(status('not_configured'), false)).toMatchObject({
      show: true,
      google: false,
      first: 'apple',
    });
    for (const done of [status('connected'), status('error'), status('disconnected', true)]) {
      expect(calendarOffer(done, false).show).toBe(false);
    }
  });

  it('builds the same-origin .ics path for a manage token', () => {
    expect(bookingIcsPath('abc_123-x')).toBe('/api/v1/public/manage/abc_123-x/ics');
  });
});
