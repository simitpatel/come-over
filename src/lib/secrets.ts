// Links are the only credentials. Each is id + HMAC, so nothing secret is stored for them.
import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes, timingSafeEqual } from 'node:crypto';

function secret(): string {
  const s = process.env.APP_SECRET;
  if (s && s.length >= 32) return s;
  if (process.env.NODE_ENV === 'production') throw new Error('APP_SECRET must be set to 32+ characters');
  return 'local-development-only-secret-000000';
}

export type Purpose = 'manage' | 'guest' | 'unsub' | 'verify' | 'ip';
export const sign = (purpose: Purpose, value: string) =>
  createHmac('sha256', secret()).update(`${purpose}:${value}`).digest('base64url').slice(0, 27);

export const makeToken = (purpose: Purpose, id: string) => `${id}.${sign(purpose, id)}`;

export function matches(purpose: Purpose, value: string, sig: unknown): boolean {
  if (typeof sig !== 'string') return false;
  const a = Buffer.from(sign(purpose, value)), b = Buffer.from(sig);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** The id inside a valid token, or null. */
export function readToken(purpose: Purpose, token: unknown): string | null {
  if (typeof token !== 'string') return null;
  const i = token.lastIndexOf('.');
  if (i < 1) return null;
  const id = token.slice(0, i);
  return matches(purpose, id, token.slice(i + 1)) ? id : null;
}

const ALPHABET = '23456789abcdefghjkmnpqrstuvwxyz';
export const newEventId = () => {
  let s = '';
  while (s.length < 10) for (const b of randomBytes(16)) if (b < 248 && s.length < 10) s += ALPHABET[b % 31];
  return s;
};

const boxKey = () => Buffer.from(hkdfSync('sha256', secret(), '', 'own-resend-key', 32));

/** Encrypt a host's own Resend key, bound to its event so it can't be moved to another row. */
export function seal(text: string, eventId: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', boxKey(), iv).setAAD(Buffer.from(eventId));
  return Buffer.concat([iv, c.update(text, 'utf8'), c.final(), c.getAuthTag()]).toString('base64');
}
export function unseal(box: string, eventId: string): string {
  const b = Buffer.from(box, 'base64');
  const d = createDecipheriv('aes-256-gcm', boxKey(), b.subarray(0, 12)).setAAD(Buffer.from(eventId));
  d.setAuthTag(b.subarray(-16));
  return Buffer.concat([d.update(b.subarray(12, -16)), d.final()]).toString('utf8');
}
