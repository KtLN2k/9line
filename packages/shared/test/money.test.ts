import { describe, expect, it } from 'vitest';
import { formatPrice, parseShekelsToAgorot } from '../src/money';

const strip = (s: string) => s.replace(/[‎‏ ]/g, ' ').replace(/\s+/g, ' ').trim();

describe('money', () => {
  it('formats whole shekels without decimals', () => {
    expect(strip(formatPrice(9000))).toBe('90 ₪');
  });
  it('formats agorot with two decimals', () => {
    expect(strip(formatPrice(9050))).toBe('90.50 ₪');
  });
  it('formats thousands', () => {
    expect(strip(formatPrice(120000))).toBe('1,200 ₪');
  });
  it('rejects non-integer or negative', () => {
    expect(() => formatPrice(10.5)).toThrow(RangeError);
    expect(() => formatPrice(-1)).toThrow(RangeError);
  });
  it('parses owner input', () => {
    expect(parseShekelsToAgorot('90')).toBe(9000);
    expect(parseShekelsToAgorot('90.5')).toBe(9050);
    expect(parseShekelsToAgorot('₪ 1,200')).toBe(120000);
    expect(parseShekelsToAgorot('0.05')).toBe(5);
    expect(parseShekelsToAgorot('90.555')).toBeNull();
    expect(parseShekelsToAgorot('-5')).toBeNull();
    expect(parseShekelsToAgorot('abc')).toBeNull();
    expect(parseShekelsToAgorot('')).toBeNull();
  });
});
