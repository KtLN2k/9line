/** Prices are stored as integer agorot (1 ₪ = 100 agorot). Never use floats for money. */

const withDecimals = new Intl.NumberFormat('he-IL', {
  style: 'currency',
  currency: 'ILS',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const wholeShekels = new Intl.NumberFormat('he-IL', {
  style: 'currency',
  currency: 'ILS',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

export function assertAgorot(value: number): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`Invalid agorot amount: ${value}`);
  }
}

/** 9000 → "‏90 ₪", 9050 → "‏90.50 ₪" (he-IL places the symbol after the number). */
export function formatPrice(agorot: number): string {
  assertAgorot(agorot);
  const shekels = agorot / 100;
  return agorot % 100 === 0 ? wholeShekels.format(shekels) : withDecimals.format(shekels);
}

/**
 * Parse owner input such as "90", "90.5", "90.50", "₪90", "1,200" into agorot.
 * Returns null for invalid input (negative, >2 decimals, non-numeric, absurdly large).
 */
export function parseShekelsToAgorot(input: string): number | null {
  const cleaned = input.replace(/[₪\s,]/g, '');
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(cleaned)) return null;
  const [whole = '0', fraction = ''] = cleaned.split('.');
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
}
