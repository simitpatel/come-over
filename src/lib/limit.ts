// Fixed-window rate limits, keyed by a hash of the caller's IP.
import { db } from './db';
import { sign } from './secrets';

export async function allow(name: string, who: string, max: number, windowSec: number): Promise<boolean> {
  const slot = Math.floor(Date.now() / 1000 / windowSec);
  const d = await db();
  const { rows } = await d.query(
    `insert into counters(key, n, expires_at) values ($1, 1, now() + make_interval(secs => $2))
     on conflict (key) do update set n = counters.n + 1 returning n`,
    [`rate:${name}:${sign('ip', who)}:${slot}`, windowSec * 2]);
  if (Math.random() < 0.02) await d.query('delete from counters where expires_at < now()');
  return rows[0].n <= max;
}
export const ipOf = (h: Headers) =>
  h.get('x-vercel-forwarded-for') ?? h.get('x-real-ip') ?? h.get('x-forwarded-for')?.split(',')[0].trim() ?? 'local';
