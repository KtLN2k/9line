/**
 * Israeli phone numbers. Stored as E.164 (+9725XXXXXXXX); displayed as 05X-XXX-XXXX.
 * Accepts 05X-XXXXXXX, 0X-XXXXXXX landlines, +972 / 972 prefixes, spaces and dashes.
 */
export function normalizeIsraeliPhone(input: string): string | null {
  const digits = input.replace(/[\s\-().]/g, '');
  let national: string;
  if (/^\+972\d{8,9}$/.test(digits)) national = `0${digits.slice(4)}`;
  else if (/^972\d{8,9}$/.test(digits)) national = `0${digits.slice(3)}`;
  else if (/^0\d{8,9}$/.test(digits)) national = digits;
  else return null;
  // Mobile 05X (10 digits), landline 02/03/04/08/09 (9 digits), 07X VoIP (10 digits).
  if (!/^(05\d{8}|0[23489]\d{7}|07\d{8})$/.test(national)) return null;
  return `+972${national.slice(1)}`;
}

export function formatIsraeliPhone(e164: string): string {
  if (!e164.startsWith('+972')) return e164;
  const n = `0${e164.slice(4)}`;
  return n.length === 10
    ? `${n.slice(0, 3)}-${n.slice(3, 6)}-${n.slice(6)}`
    : `${n.slice(0, 2)}-${n.slice(2, 5)}-${n.slice(5)}`;
}

/**
 * A wa.me chat link for a number stored as E.164. With `text`, WhatsApp opens the chat with that
 * message already typed, so the customer only has to press send (they can still edit it).
 */
export function whatsappLink(e164: string, text?: string): string {
  const digits = e164.replace(/\D/g, '');
  const message = text?.trim();
  return message ? `https://wa.me/${digits}?text=${encodeURIComponent(message)}` : `https://wa.me/${digits}`;
}

/** The message a customer's WhatsApp chat starts with when they tap the button on a business page. */
export function whatsappGreeting(businessName: string): string {
  return `היי ${businessName.trim()}, הגעתי מהעמוד שלכם ב־9line ויש לי שאלה.`;
}
