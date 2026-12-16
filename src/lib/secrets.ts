// The links are the keys.
//
// A host link carries a random secret. The invite link's secret is derived from it, one way. Rows are
// found by a hash of the invite secret, so the database holds no secret that opens anything, and neither
// does the server's configuration. APP_SECRET is mixed in, so a leaked database plus a leaked link isn't
// enough either.
//
//   host secret ──► invite secret ──► row id, and the key to what guests may see
//        └────────► a key pair: guests' emails and notes are sealed to it, so an invite link can't open them
import {
  createCipheriv, createDecipheriv, createHmac, createPrivateKey, createPublicKey, diffieHellman,
  generateKeyPairSync, hkdfSync, randomBytes, timingSafeEqual, type KeyObject,
} from 'node:crypto';

function appSecret(): string {
  const s = process.env.APP_SECRET;
  if (s && s.length >= 32) return s;
  if (process.env.NODE_ENV === 'production') throw new Error('APP_SECRET must be set to 32+ characters');
  return 'local-development-only-secret-000000';
}

const derive = (secret: string | Buffer, label: string) => Buffer.from(hkdfSync('sha256', secret, appSecret(), label, 32));

const ALPHABET = '23456789abcdefghjkmnpqrstuvwxyz';
/** 24 characters a person can read out loud: about 118 bits. */
function encode(bytes: Buffer): string {
  let n = BigInt(`0x${bytes.toString('hex')}`), s = '';
  while (s.length < 24) { s += ALPHABET[Number(n % 31n)]; n /= 31n; }
  return s;
}
export const isSecret = (s: unknown): s is string => typeof s === 'string' && /^[2-9a-hjkmnp-z]{24}$/.test(s);
export const newSecret = () => encode(randomBytes(32));
export const inviteSecret = (host: string) => encode(derive(host, 'invite'));
export const rowId = (kind: 'event' | 'guest', secret: string) => derive(secret, `${kind}-id`).toString('base64url').slice(0, 27);

// ---- Locking with a secret ----

function gcmLock(key: Buffer, text: string): Buffer {
  const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key, iv);
  return Buffer.concat([iv, c.update(text, 'utf8'), c.final(), c.getAuthTag()]);
}
function gcmOpen(key: Buffer, b: Buffer): string {
  const d = createDecipheriv('aes-256-gcm', key, b.subarray(0, 12), { authTagLength: 16 });
  d.setAuthTag(b.subarray(-16));
  return Buffer.concat([d.update(b.subarray(12, -16)), d.final()]).toString('utf8');
}
/** `use` keeps one field's ciphertext from being passed off as another's. */
export const lock = (secret: string, use: string, value: unknown) => gcmLock(derive(secret, `lock:${use}`), JSON.stringify(value)).toString('base64');
export const unlock = <T>(secret: string, use: string, box: string): T => JSON.parse(gcmOpen(derive(secret, `lock:${use}`), Buffer.from(box, 'base64')));

// ---- Sealing to the host: anyone can seal, only the host link can open ----

const PKCS8 = Buffer.from('302e020100300506032b656e04220420', 'hex'), SPKI = Buffer.from('302a300506032b656e032100', 'hex');
const hostPrivate = (host: string) => createPrivateKey({ key: Buffer.concat([PKCS8, derive(host, 'x25519')]), format: 'der', type: 'pkcs8' });
const raw = (k: KeyObject) => k.export({ format: 'der', type: 'spki' }).subarray(-32);
const fromRaw = (b: Buffer) => createPublicKey({ key: Buffer.concat([SPKI, b]), format: 'der', type: 'spki' });
export const hostPublic = (host: string) => raw(createPublicKey(hostPrivate(host))).toString('base64');

const sealKey = (shared: Buffer, from: Buffer, to: Buffer) => derive(Buffer.concat([shared, from, to]), 'seal');
export function sealToHost(pub: string, value: unknown): string {
  const to = Buffer.from(pub, 'base64'), once = generateKeyPairSync('x25519'), from = raw(once.publicKey);
  const key = sealKey(diffieHellman({ privateKey: once.privateKey, publicKey: fromRaw(to) }), from, to);
  return Buffer.concat([from, gcmLock(key, JSON.stringify(value))]).toString('base64');
}
/** Opens boxes sealed to this host. Deriving the key once matters when there are 500 guests. */
export function hostOpener(host: string): <T>(box: string) => T {
  const privateKey = hostPrivate(host), to = raw(createPublicKey(privateKey));
  return <T>(box: string): T => {
    const b = Buffer.from(box, 'base64'), from = b.subarray(0, 32);
    return JSON.parse(gcmOpen(sealKey(diffieHellman({ privateKey, publicKey: fromRaw(from) }), from, to), b.subarray(32)));
  };
}

// ---- Fingerprints and signatures ----

/** Recognises a repeated address within one invite. Useless without the invite link. */
export const emailMark = (invite: string, email: string) => createHmac('sha256', derive(invite, 'email-mark')).update(email).digest('base64url');

export type Purpose = 'verify' | 'ip' | 'unsub' | 'takedown' | 'never-email';
export const sign = (purpose: Purpose, value: string) => createHmac('sha256', appSecret()).update(`${purpose}:${value}`).digest('base64url').slice(0, 27);
export function matches(purpose: Purpose, value: string, sig: unknown): boolean {
  if (typeof sig !== 'string') return false;
  const a = Buffer.from(sign(purpose, value)), b = Buffer.from(sig);
  return a.length === b.length && timingSafeEqual(a, b);
}
export const makeToken = (purpose: Purpose, value: string) => `${value}.${sign(purpose, value)}`;
export function readToken(purpose: Purpose, token: unknown): string | null {
  if (typeof token !== 'string') return null;
  const i = token.lastIndexOf('.');
  if (i < 1) return null;
  const value = token.slice(0, i);
  return matches(purpose, value, token.slice(i + 1)) ? value : null;
}
