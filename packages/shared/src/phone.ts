/** Indian mobile number helpers. Numbers are stored as 10 digits without country code. */

const MOBILE_RE = /^[6-9]\d{9}$/;

/** Strip spaces, dashes, a leading +91 / 91 / 0. Returns digits only. */
export function normalizePhone(input: string): string {
  let digits = input.replace(/[^\d]/g, '');
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  return digits;
}

/** True when the number looks like a valid Indian mobile number that can receive SMS. */
export function isValidIndianMobile(input: string): boolean {
  return MOBILE_RE.test(normalizePhone(input));
}

/** E.164 form for SMS providers. Throws for numbers that are not valid mobiles. */
export function toE164(input: string): string {
  const n = normalizePhone(input);
  if (!MOBILE_RE.test(n)) throw new Error('INVALID_MOBILE_NUMBER');
  return `+91${n}`;
}

/** Mask for logs and delivery records: 98xxxxxx21 */
export function maskPhone(input: string | null | undefined): string {
  if (!input) return '';
  const n = normalizePhone(input);
  if (n.length < 4) return 'x'.repeat(n.length);
  return `${n.slice(0, 2)}${'x'.repeat(Math.max(0, n.length - 4))}${n.slice(-2)}`;
}
