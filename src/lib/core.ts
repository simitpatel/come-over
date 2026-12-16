// Everything the app does, as plain functions. Server actions and routes are thin wrappers.
// Rows come out of the database locked; a link's secret opens them here and nowhere else.
import { db, type Row } from './db';
import { allow } from './limit';
import {
  emailMark, hostOpener, hostPublic, inviteSecret, isSecret, lock, matches, newSecret, readToken, rowId, sealToHost, sign, unlock,
} from './secrets';
import { fromLocalInput, validZone } from './time';
import { isTemplate } from './templates';
import type { Scope } from './notice';
import { confirmationEmail, hostLinkEmail, houseSender, reportEmail, sendBulk, sendSingle, sendWith, SendError, updateEmail } from './mail';

export class UserError extends Error {}
const MAX_GUESTS = 500;
export const KEEP_DAYS = 30;

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\r\n/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').trim().slice(0, max) : '');
const line = (v: unknown, max: number) => text(v, max).replace(/\s+/g, ' ');
const EMAIL = /^[^\s@<>"(),;:\\]+@[^\s@<>"(),;:\\]+\.[^\s@<>"(),;:\\.]{2,}$/;
function email(v: unknown): string | null {
  const s = line(v, 255).toLowerCase();
  if (!s) return null;
  if (!EMAIL.test(s)) throw new UserError('That email address doesn’t look right.');
  return s;
}

export type Input = Record<string, unknown>;
interface Details { template: string; title: string; host_name: string; tz: string; starts_at: string; ends_at: string | null; place: string; details: string; show_guests: boolean }
function eventFields(i: Input): Details {
  const title = line(i.title, 80), host_name = line(i.host_name, 60), tz = line(i.tz, 60);
  if (!isTemplate(i.template)) throw new UserError('Pick a design.');
  if (!title) throw new UserError('Give your invite a title.');
  if (!host_name) throw new UserError('Add your name so guests know who’s hosting.');
  if (!validZone(tz)) throw new UserError('That time zone isn’t recognised.');
  const starts = fromLocalInput(String(i.starts ?? ''), tz);
  if (!starts) throw new UserError('Add a date and start time.');
  let ends: Date | null = null;
  if (i.ends) {
    ends = fromLocalInput(String(i.ends), tz);
    if (!ends || ends <= starts) throw new UserError('The end time has to be after the start.');
  }
  if ((ends ?? starts).getTime() > Date.now() + 730 * 86400_000) throw new UserError('Pick a date within the next two years.');
  return { template: i.template, title, host_name, tz, starts_at: starts.toISOString(), ends_at: ends?.toISOString() ?? null, place: line(i.place, 200), details: text(i.details, 2000), show_guests: i.show_guests === 'on' || i.show_guests === true };
}
/** A whole day only, so the one date we can read says little about when the party is. */
const deleteOn = (d: Details) => new Date(Math.max(Date.now(), Date.parse(d.ends_at ?? d.starts_at)) + (KEEP_DAYS + 1) * 86400_000).toISOString().slice(0, 10);

// ---- Events ----

/** Open an invite with its link. */
export async function getEvent(invite: unknown): Promise<Row | null> {
  if (!isSecret(invite)) return null;
  const r = (await (await db()).query('select * from events where id = $1 and delete_on > current_date', [rowId('event', invite)])).rows[0];
  return r ? { id: r.id, invite, host_pub: r.host_pub, cancelled_at: r.cancelled_at, ...unlock<Details>(invite, 'details', r.details) } : null;
}
/** Open an invite with the host link, which also opens the host's own fields. */
export async function managed(host: unknown): Promise<Row> {
  const e = isSecret(host) ? await getEvent(inviteSecret(host)) : null;
  if (!e) throw new UserError('This host link doesn’t work. Check that you copied all of it. Invites are deleted 30 days after the event.');
  const r = (await (await db()).query('select host_email, host_verified_at, own_key from events where id = $1', [e.id])).rows[0];
  if (!r) throw new UserError('This invite was just deleted.');
  return { ...e, host, host_verified_at: r.host_verified_at,
    host_email: r.host_email ? unlock<string>(host as string, 'email', r.host_email) : null,
    own: r.own_key ? unlock<{ key: string; from: string }>(host as string, 'own-key', r.own_key) : null };
}
const verifyValue = (e: Row) => `${e.id}:${e.host_email}`;
const sendHostLink = (e: Row) => sendSingle(e, hostLinkEmail(e, sign('verify', verifyValue(e))));

export async function createEvent(i: Input, ip: string): Promise<{ token: string; invite: string; emailed: boolean }> {
  const f = eventFields(i), to = email(i.host_email);
  if (!(await allow('create', ip, 10, 3600))) throw new UserError('That’s a lot of invites in one hour. Try again a little later.');
  const host = newSecret(), invite = inviteSecret(host);
  await (await db()).query(
    'insert into events(id, details, host_pub, host_email, delete_on) values ($1,$2,$3,$4,$5)',
    [rowId('event', invite), lock(invite, 'details', f), hostPublic(host), to && lock(host, 'email', to), deleteOn(f)]);
  return { token: host, invite, emailed: to ? await sendHostLink(await managed(host)) : false };
}
export async function updateEvent(host: string, i: Input): Promise<void> {
  const e = await managed(host), f = eventFields(i);
  await (await db()).query('update events set details = $2, delete_on = $3 where id = $1', [e.id, lock(e.invite, 'details', f), deleteOn(f)]);
}
export async function setCancelled(host: string, cancelled: boolean): Promise<void> {
  const e = await managed(host);
  await (await db()).query('update events set cancelled_at = case when $2 then now() end where id = $1', [e.id, cancelled]);
}
export async function deleteEvent(host: string): Promise<void> {
  await (await db()).query('delete from events where id = $1', [(await managed(host)).id]);
}

/** Email the host their link. Opening it proves the address is theirs, which updates require. */
export async function emailHostLink(host: string, address: unknown, ip: string): Promise<void> {
  const e = await managed(host), to = email(address);
  if (!to) throw new UserError('Add your email address.');
  if (!(await allow('hostlink', ip, 5, 3600))) throw new UserError('Too many emails requested. Try again in an hour.');
  await (await db()).query('update events set host_email = $2, host_verified_at = case when $3 then host_verified_at end where id = $1',
    [e.id, lock(host, 'email', to), e.host_email === to]);
  if (!(await sendHostLink({ ...e, host_email: to }))) throw new UserError('That email couldn’t be sent right now. Your host link still works, so bookmark this page.');
}
export async function verifyHost(host: string, sig: unknown): Promise<boolean> {
  const e = await managed(host);
  if (!e.host_email || !matches('verify', verifyValue(e), sig)) return false;
  await (await db()).query('update events set host_verified_at = coalesce(host_verified_at, now()) where id = $1', [e.id]);
  return true;
}

// ---- Guests ----

type Private = { email: string | null; note: string };
/** What anyone with the invite link may see. */
export async function guestsOf(e: Row): Promise<Row[]> {
  const { rows } = await (await db()).query('select id, name, status, plus_ones from guests where event_id = $1 order by created_at', [e.id]);
  return rows.map((g) => ({ ...g, name: unlock<string>(e.invite, 'name', g.name) }));
}
/** What the host sees: the same, plus emails and notes. */
export async function guestsForHost(e: Row): Promise<Row[]> {
  const open = hostOpener(e.host);
  const { rows } = await (await db()).query('select * from guests where event_id = $1 order by created_at', [e.id]);
  return rows.map((g) => ({ id: g.id, status: g.status, plus_ones: g.plus_ones, email_mark: g.email_mark, unsubscribed_at: g.unsubscribed_at, updated_at: g.updated_at,
    name: unlock<string>(e.invite, 'name', g.name), ...open<Private & { secret: string }>(g.for_host) }));
}
function guestFields(i: Input) {
  const name = line(i.name, 60), status = String(i.status ?? '');
  if (!['yes', 'maybe', 'no'].includes(status)) throw new UserError('Choose going, maybe or can’t go.');
  if (!name) throw new UserError('Add your name.');
  const plus = Math.trunc(Number(i.plus_ones ?? 0));
  return { name, status, plus_ones: status === 'no' || !(plus > 0) ? 0 : Math.min(plus, 10), email: email(i.email), note: text(i.note, 280) };
}
const locked = (e: Row, secret: string, f: ReturnType<typeof guestFields>) => {
  const mine: Private = { email: f.email, note: f.note };
  return [rowId('guest', secret), e.id, lock(e.invite, 'name', f.name), f.status, f.plus_ones, lock(secret, 'mine', mine),
    sealToHost(e.host_pub, { ...mine, secret }), f.email && emailMark(e.invite, f.email)];
};
async function suppressedAmong(addresses: string[]): Promise<Set<string>> {
  const marks = new Map(addresses.map((a) => [sign('never-email', a), a]));
  const { rows } = await (await db()).query('select mark from suppressed where mark = any($1)', [[...marks.keys()]]);
  return new Set(rows.map((r) => marks.get(r.mark)!));
}

export async function rsvp(invite: string, i: Input, ip: string): Promise<{ token: string; emailed: boolean }> {
  const e = await getEvent(invite);
  if (!e) throw new UserError('This invite no longer exists.');
  if (e.cancelled_at) throw new UserError('This one’s been called off.');
  const f = guestFields(i);
  if (!(await allow('rsvp', ip, 40, 3600))) throw new UserError('Too many replies from this connection. Try again in an hour.');
  const d = await db();
  const secret = newSecret(), row = locked(e, secret, f);
  const before = (await d.query(
    'select count(*)::int as n, coalesce(bool_or(email_mark = $2), false) as seen from guests where event_id = $1', [e.id, row[7]])).rows[0];
  if (before.n >= MAX_GUESTS) throw new UserError('This invite has reached its limit of 500 replies.');
  await d.query('insert into guests(id, event_id, name, status, plus_ones, mine, for_host, email_mark) values ($1,$2,$3,$4,$5,$6,$7,$8)', row);
  // One confirmation per address per event, so nobody can use the form to flood an inbox.
  const emailed = f.email && !before.seen && !(await suppressedAmong([f.email])).size
    ? await sendSingle(e, confirmationEmail(e, { ...f, id: row[0], secret })) : false;
  return { token: secret, emailed };
}
export async function guestByLink(e: Row, secret: unknown): Promise<Row | null> {
  if (!isSecret(secret)) return null;
  const g = (await (await db()).query('select * from guests where id = $1 and event_id = $2', [rowId('guest', secret), e.id])).rows[0];
  return g ? { id: g.id, secret, status: g.status, plus_ones: g.plus_ones, name: unlock<string>(e.invite, 'name', g.name), ...unlock<Private>(secret, 'mine', g.mine) } : null;
}
export async function changeRsvp(invite: string, secret: string, i: Input): Promise<void> {
  const e = await getEvent(invite), g = e && (await guestByLink(e, secret));
  if (!e || !g) throw new UserError('This reply no longer exists.');
  await (await db()).query(
    `update guests set name=$3, status=$4, plus_ones=$5, mine=$6, for_host=$7, updated_at=now(),
       unsubscribed_at = case when email_mark is not distinct from $8 then unsubscribed_at end, email_mark=$8 where id=$1 and event_id=$2`,
    locked(e, secret, guestFields(i)));
}
export async function removeGuest(host: string, guestId: string): Promise<void> {
  await (await db()).query('delete from guests where event_id = $1 and id = $2', [(await managed(host)).id, guestId]);
}

const readUnsub = (token: unknown) => { const v = readToken('unsub', token)?.split('.'); return v?.length === 2 ? { id: v[0], mark: v[1] } : null; };
export const canUnsubscribe = (token: unknown) => readUnsub(token) !== null;
export async function unsubscribe(token: string, everything: boolean): Promise<boolean> {
  const u = readUnsub(token);
  if (!u) return false;
  const d = await db();
  await d.query(
    `update guests set unsubscribed_at = now() from guests g
     where g.id = $1 and guests.event_id = g.event_id and guests.email_mark = g.email_mark`, [u.id]);
  if (everything) await d.query('insert into suppressed(mark) values ($1) on conflict do nothing', [u.mark]);
  return true;
}

// ---- Updates ----

export type Audience = 'coming' | 'all';
/** One guest per address: who an update would reach. Pass guests if you already have them open. */
export async function recipients(e: Row, audience: Audience, guests?: Row[]): Promise<Row[]> {
  const all = (guests ?? (await guestsForHost(e))).filter((g) => g.email);
  const gone = new Set(all.filter((g) => g.unsubscribed_at).map((g) => g.email));
  for (const a of await suppressedAmong(all.map((g) => g.email))) gone.add(a);
  const latest = new Map<string, Row>();
  for (const g of all) {
    if (gone.has(g.email) || (audience === 'coming' && g.status === 'no')) continue;
    const prev = latest.get(g.email);
    if (!prev || new Date(g.updated_at) >= new Date(prev.updated_at)) latest.set(g.email, g);
  }
  return [...latest.values()].sort((a, b) => (a.email < b.email ? -1 : 1));
}

export type BlastResult = { sent: number; total: number; stopped?: 'error' | Scope };
export async function sendUpdate(host: string, i: Input): Promise<BlastResult> {
  const e = await managed(host), body = text(i.body, 2000);
  if (!body) throw new UserError('Write something first.');
  if (!e.own && !e.host_verified_at) throw new UserError('Confirm your email first: open the host link we emailed you.');
  const to = await recipients(e, i.audience === 'all' ? 'all' : 'coming');
  if (!to.length) throw new UserError('None of these guests left an email.');
  if (!(await allow('blast', e.id, 5, 86400))) throw new UserError('That’s five updates today. Give your guests a breather until tomorrow.');
  const b = (await (await db()).query('insert into blasts(event_id, body, recipients) values ($1,$2,$3) returning *',
    [e.id, lock(host, 'update', body), JSON.stringify(to.map((g) => g.id))])).rows[0];
  const r = await deliver(e, b, to);
  // Nothing went out because of the allowance: forget it, the host still has the text in the box.
  if (!r.sent && r.stopped && r.stopped !== 'error') await (await db()).query('delete from blasts where id = $1', [b.id]);
  return r;
}
export async function resumeUpdate(host: string, blastId: string): Promise<BlastResult> {
  const e = await managed(host);
  if (!e.own && !e.host_verified_at) throw new UserError('Confirm your email first.');
  if (!(await allow('resume', e.id, 20, 86400))) throw new UserError('Too many tries today. Try again tomorrow.');
  const b = (await (await db()).query('select * from blasts where event_id = $1 and id::text = $2', [e.id, blastId])).rows[0];
  if (!b) throw new UserError('That update no longer exists.');
  return deliver(e, b, await recipients(e, 'all'));
}
async function deliver(e: Row, b: Row, reachable: Row[]): Promise<BlastResult> {
  const d = await db(), body = unlock<string>(e.host, 'update', b.body);
  const ids = b.recipients as string[], byId = new Map(reachable.map((g) => [g.id, g]));
  const todo = ids.slice(b.sent_count).map((id) => byId.get(id)).filter((g): g is Row => !!g);
  let cursor = 0;
  const r = await sendBulk(e, todo.map((g) => updateEmail(e, g, body)), b.id, async (n) => {
    // Advance past the last guest in this batch, including anyone skipped along the way.
    cursor += n;
    await d.query('update blasts set sent_count = $2 where id = $1', [b.id, ids.indexOf(todo[cursor - 1].id) + 1]);
  });
  if (!r.stopped) await d.query('update blasts set sent_count = $2 where id = $1', [b.id, ids.length]);
  return { ...r, total: todo.length };
}
export async function updatesOf(e: Row): Promise<Row[]> {
  const { rows } = await (await db()).query('select id, body, sent_count, jsonb_array_length(recipients) as total, created_at from blasts where event_id = $1 order by created_at desc', [e.id]);
  return rows.map((b) => ({ ...b, body: unlock<string>(e.host, 'update', b.body) }));
}

// ---- A host's own Resend key ----

export async function saveOwnKey(host: string, i: Input, ip: string): Promise<void> {
  const e = await managed(host), key = line(i.key, 200), address = email(i.from), to = email(i.test_to) ?? e.host_email;
  if (!/^re_[A-Za-z0-9_]{10,}$/.test(key)) throw new UserError('Resend keys start with “re_”. Copy the whole key.');
  if (!address) throw new UserError('Add the address to send from. It has to be on a domain you’ve verified in Resend.');
  if (!to) throw new UserError('Add an address for the test email.');
  if (!(await allow('ownkey', ip, 10, 3600))) throw new UserError('Too many tries. Wait an hour and try again.');
  const name = e.host_name.replace(/[^\p{L}\p{N} .'’&-]/gu, '').trim();
  const from = name ? `"${name}" <${address}>` : address;
  try {
    await sendWith({ key, from }, {
      to, subject: 'Your Resend key works', text: `Updates for ${e.title} will now send from ${address}.`,
      html: '<p>Your Resend key works. Updates for your invite will now send from this address.</p>',
    });
  } catch (err) {
    throw new UserError(`Resend turned down the test email: ${err instanceof SendError ? err.message : 'unknown error'}`);
  }
  await (await db()).query('update events set own_key = $2 where id = $1', [e.id, lock(host, 'own-key', { key, from })]);
}
export async function removeOwnKey(host: string): Promise<void> {
  await (await db()).query('update events set own_key = null where id = $1', [(await managed(host)).id]);
}

// ---- Reports, takedowns, cleanup ----

export const reportsOn = () => !!(process.env.REPORT_TO && houseSender());
/** Emails whoever runs this site. Nothing is stored: the link would unlock the invite in our own database. */
export async function report(invite: string, reason: unknown, ip: string): Promise<void> {
  const e = await getEvent(invite), why = text(reason, 2000), s = houseSender(), to = process.env.REPORT_TO;
  if (!e) throw new UserError('This invite no longer exists.');
  if (!why) throw new UserError('Tell us what’s wrong with it.');
  if (!(await allow('report', ip, 5, 3600)) || !(await allow('reports', 'all', 30, 86400))) throw new UserError('We’ve had too many reports at once. Try again later.');
  const failed = new UserError('Your report couldn’t be sent. Try again in a few minutes.');
  if (!s || !to) throw failed;
  await sendWith(s, reportEmail(to, e, why)).catch(() => { throw failed; });
}
export async function takeDown(token: unknown): Promise<boolean> {
  const id = readToken('takedown', token);
  if (!id) return false;
  await (await db()).query('delete from events where id = $1', [id]);
  return true;
}
export async function cleanUp(): Promise<number> {
  const d = await db();
  const { rows } = await d.query('delete from events where delete_on <= current_date returning id');
  await d.query(`delete from counters where expires_at < now()
    or (key like 'email:event:%' and not exists (select 1 from events e where counters.key = 'email:event:' || e.id))`);
  return rows.length;
}
export const emailIsOn = () => houseSender() !== null;
