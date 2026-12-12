import { describe, expect, it } from 'vitest';
import { formatIsraeliPhone, normalizeIsraeliPhone, whatsappGreeting, whatsappLink } from '../src/phone';

describe('normalizeIsraeliPhone', () => {
  it('turns every common way of writing an Israeli mobile into E.164', () => {
    for (const v of [
      '050-7635290',
      '0507635290',
      '050 763 5290',
      '+972507635290',
      '972-50-763-5290',
      '(050) 7635290',
    ])
      expect(normalizeIsraeliPhone(v)).toBe('+972507635290');
  });
  it('accepts landlines and 07X numbers (WhatsApp Business can run on them)', () => {
    expect(normalizeIsraeliPhone('03-1234567')).toBe('+97231234567');
    expect(normalizeIsraeliPhone('077-1234567')).toBe('+972771234567');
  });
  it('rejects numbers that are not Israeli or are the wrong length', () => {
    for (const v of ['12345', '050-12345', '+1 415 555 0100', '06-1234567', 'abc'])
      expect(normalizeIsraeliPhone(v)).toBeNull();
  });
});

describe('formatIsraeliPhone', () => {
  it('shows mobiles and landlines the way Israelis write them', () => {
    expect(formatIsraeliPhone('+972507635290')).toBe('050-763-5290');
    expect(formatIsraeliPhone('+97231234567')).toBe('03-123-4567');
  });
});

describe('whatsappLink', () => {
  it('builds a wa.me link from the digits only', () => {
    expect(whatsappLink('+972507635290')).toBe('https://wa.me/972507635290');
  });
  it('adds a typed-in message when given one', () => {
    const href = whatsappLink('+972507635290', 'היי, יש לי שאלה & עוד');
    expect(href.startsWith('https://wa.me/972507635290?text=')).toBe(true);
    expect(new URL(href).searchParams.get('text')).toBe('היי, יש לי שאלה & עוד');
  });
  it('leaves the message out when it is empty', () => {
    expect(whatsappLink('+972507635290', '  ')).toBe('https://wa.me/972507635290');
  });
});

describe('whatsappGreeting', () => {
  it('names the business and says where the customer came from', () => {
    expect(whatsappGreeting(' סטודיו נועה ')).toBe('היי סטודיו נועה, הגעתי מהעמוד שלכם ב־9line ויש לי שאלה.');
  });
});
