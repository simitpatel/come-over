// The shared email allowance: what Come Over will pay to send, per event, per day and per month.
// Counted before sending, inside one transaction, so parallel sends can't slip past a cap.
import { db, type Q } from './db';
import type { Remaining, Scope as AnyScope } from './notice';

type Scope = Exclude<AnyScope, 'off'>;

const num = (name: string, fallback: number) => {
  const raw = process.env[name];
  const n = raw ? Number(raw) : NaN;
  return Number.isInteger(n) && n >= 0 ? n : fallback;
};
export const caps = () => ({
  event: num('EMAIL_CAP_EVENT', 100),
  day: num('EMAIL_CAP_DAY', 80),
  month: num('EMAIL_CAP_MONTH', 1500),
});

/** Updates stop at this share of the app-wide caps, so RSVP confirmations still get through. */
const BLAST_SHARE = 0.8;

const keys = (eventId: string, now = new Date()): Record<Scope, string> => ({
  event: `email:event:${eventId}`,
  day: `email:day:${now.toISOString().slice(0, 10)}`,
  month: `email:month:${now.toISOString().slice(0, 7)}`,
});
const limits = (kind: 'single' | 'blast') => {
  const c = caps();
  return kind === 'single' ? c
    : { event: c.event, day: Math.floor(c.day * BLAST_SHARE), month: Math.floor(c.month * BLAST_SHARE) };
};
const ORDER: Scope[] = ['event', 'day', 'month'];

class Over extends Error { constructor(public scope: Scope) { super(scope); } }

export async function reserve(eventId: string, n: number, kind: 'single' | 'blast'):
Promise<{ ok: true; refund: (n: number) => Promise<void> } | { ok: false; scope: Scope }> {
  const k = keys(eventId), lim = limits(kind);
  try {
    await (await db()).tx(async (q: Q) => {
      for (const scope of ORDER) {
        const { rows } = await q.query(
          `insert into counters(key, n, expires_at) values ($1, $2, case when $3 then now() + interval '62 days' end)
           on conflict (key) do update set n = counters.n + $2 returning n`, [k[scope], n, scope !== 'event']);
        if (rows[0].n > lim[scope]) throw new Over(scope);
      }
    });
  } catch (e) {
    if (e instanceof Over) return { ok: false, scope: e.scope };
    throw e;
  }
  return {
    ok: true,
    refund: async (m) => {
      if (m > 0) await (await db()).query(
        `update counters set n = greatest(0, n - $2) where key = any($1)`, [ORDER.map((s) => k[s]), m]);
    },
  };
}

/** How many update emails this event could still send, and which cap is the tight one. */
export async function remaining(eventId: string): Promise<Remaining> {
  const k = keys(eventId), lim = limits('blast');
  const { rows } = await (await db()).query('select key, n from counters where key = any($1)', [ORDER.map((s) => k[s])]);
  const used = (s: Scope) => rows.find((r) => r.key === k[s])?.n ?? 0;
  let best = { left: Infinity, scope: 'event' as Scope };
  for (const s of ORDER) {
    const left = Math.max(0, lim[s] - used(s));
    if (left < best.left) best = { left, scope: s };
  }
  return { ...best, eventUsed: used('event'), eventCap: caps().event };
}
