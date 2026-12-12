import { describe, expect, it } from 'vitest';
import { googleCalendarUrl, outlookCalendarUrl, utcStamp } from '../src/calendar-links';

const event = {
  title: 'תספורת · מספרת רותם',
  // 14 Dec 2026, 10:30–11:15 in Israel (UTC+2).
  startsAt: Date.UTC(2026, 11, 14, 8, 30),
  endsAt: Date.UTC(2026, 11, 14, 9, 15),
  details: 'מספר אישור: AB12\nשינוי או ביטול: https://9line.co.il/m/x',
  location: 'הרצל 1, תל אביב',
  timeZone: 'Asia/Jerusalem',
};

describe('add-to-calendar links', () => {
  it('stamps times in UTC basic format', () => {
    expect(utcStamp(event.startsAt)).toBe('20261214T083000Z');
  });

  it('prefills a Google Calendar event with times, place and details', () => {
    const url = new URL(googleCalendarUrl(event));
    expect(url.origin + url.pathname).toBe('https://calendar.google.com/calendar/render');
    expect(url.searchParams.get('action')).toBe('TEMPLATE');
    expect(url.searchParams.get('text')).toBe(event.title);
    expect(url.searchParams.get('dates')).toBe('20261214T083000Z/20261214T091500Z');
    expect(url.searchParams.get('location')).toBe(event.location);
    expect(url.searchParams.get('details')).toBe(event.details);
    expect(url.searchParams.get('ctz')).toBe('Asia/Jerusalem');
  });

  it('prefills an Outlook event', () => {
    const url = new URL(outlookCalendarUrl(event));
    expect(url.hostname).toBe('outlook.live.com');
    expect(url.searchParams.get('subject')).toBe(event.title);
    expect(url.searchParams.get('startdt')).toBe('2026-12-14T08:30:00.000Z');
    expect(url.searchParams.get('enddt')).toBe('2026-12-14T09:15:00.000Z');
  });

  it('leaves the place out when the business has no address', () => {
    expect(new URL(googleCalendarUrl({ ...event, location: null })).searchParams.has('location')).toBe(false);
    expect(new URL(outlookCalendarUrl({ ...event, location: null })).searchParams.has('location')).toBe(
      false,
    );
  });
});
