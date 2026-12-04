/**
 * Offline login verifier: PBKDF2-SHA256 of the password with a random salt, kept only on this device
 * (inside the encrypted SQLite database on Android). The password itself is never stored.
 */
const ITERATIONS = 150_000;
const enc = new TextEncoder();
const toHex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const fromHex = (h: string) => new Uint8Array(h.match(/.{2}/g)!.map((x) => parseInt(x, 16)));

async function derive(password: string, salt: Uint8Array, iterations: number): Promise<string> {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations }, key, 256);
  return toHex(bits);
}

export interface Verifier {
  salt: string;
  hash: string;
  iterations: number;
}

export async function createVerifier(password: string): Promise<Verifier> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return { salt: toHex(salt), hash: await derive(password, salt, ITERATIONS), iterations: ITERATIONS };
}

export async function checkVerifier(password: string, v: Verifier): Promise<boolean> {
  const h = await derive(password, fromHex(v.salt), v.iterations);
  // constant-time compare
  if (h.length !== v.hash.length) return false;
  let diff = 0;
  for (let i = 0; i < h.length; i++) diff |= h.charCodeAt(i) ^ v.hash.charCodeAt(i);
  return diff === 0;
}
