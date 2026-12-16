// Everything the app does, as plain functions. Server actions and routes are thin wrappers.
import { db, type Row } from './db';
import { allow } from './limit';
import { makeToken, matches, newEventId, readToken, seal, sign } from './secrets';
import { fromLocalInput, validZone } from './time';
import { isTemplate } from './templates';
import type { Scope } from './notice';
import { confirmationEmail, hostLinkEmail, sendBulk, sendSingle, sendWith, senderFor, SendError, updateEmail } from './mail';

export class UserError extends Error {}
const MAX_GUESTS = 500;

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
function eventFields(i: Input) {
  const title = line(i.title, 80), host = line(i.host_name, 60), tz = line(i.tz, 60);
  if (!isTemplate(i.template)) throw new UserError('Pick a design.');
  if (!title) throw new UserError('Give your invite a title.');
  if (!host) throw new UserError('Add your name so guests know who’s hosting.');
  if (!validZone(tz)) throw new UserError('That time zone isn’t recognised.');
  const starts = fromLocalInput(String(i.starts ?? ''), tz);
  if (!starts) throw new UserError('Add a date and start time.');
  let ends: Date | null = null;
  if (i.ends) {
    ends = fromLocalInput(String(i.ends), tz);
    if (!ends || ends <= starts) throw new UserError('The end time has to be after the start.');
  }
  return { template: i.template as string, title, host, tz, starts, ends, place: line(i.place, 200), details: text(i.details, 2000), show: i.show_guests === 'on' || i.show_guests === true };
}

// ---- Events ----

export async function getEvent(id: string): Promise<Row | null> {
  return (await (await db()).query('select * from events where id = $1', [id])).rows[0] ?? null;
}
export async function managed(token: unknown): Promise<Row> {
  const id = readToken('manage', token);
  const e = id && (await getEvent(id));
  if (!e) throw new UserError('This host link doesn’t work. Check that you copied all of it.');
  return e;
}
const verifyValue = (e: Row) => `${e.id}:${e.host_email}`;

export async function createEvent(i: Input, ip: string): Promise<{ id: string; token: string; emailed: boolean }> {
  const f = eventFields(i), to = email(i.host_email);
  if (!(await allow('create', ip, 10, 3600))) throw new UserError('That’s a lot of invites in one hour. Try again a little later.');
  const id = newEventId();
  const { rows } = await (await db()).query(
    `insert into events(id, template, title, host_name, host_email, starts_at, ends_at, tz, place, details, show_guests)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning *`,
    [id, f.template, f.title, f.host, to, f.starts, f.ends, f.tz, f.place, f.details, f.show]);
  return { id, token: makeToken('manage', id), emailed: to ? await sendHostLink(rows[0]) : false };
}
const sendHostLink = (e: Row) => sendSingle(e, hostLinkEmail(e, sign('verify', verifyValue(e))));

export async function updateEvent(token: string, i: Input): Promise<void> {
  const e = await managed(token), f = eventFields(i);
  await (await db()).query(
    `update events set template=$2, title=$3, host_name=$4, starts_at=$5, ends_at=$6, tz=$7, place=$8, details=$9, show_guests=$10 where id=$1`,
    [e.id, f.template, f.title, f.host, f.starts, f.ends, f.tz, f.place, f.details, f.show]);
}
export async function setCancelled(token: string, cancelled: boolean): Promise<void> {
  const e = await managed(token);
  await (await db()).query('update events set cancelled_at = case when $2 then now() end where id = $1', [e.id, cancelled]);
}
export async function deleteEvent(token: string): Promise<void> {
  const e = await managed(token);
  await (await db()).query('delete from events where id = $1', [e.id]);
}

/** Email the host their link. Opening it proves the address is theirs, which updates require. */
export async function emailHostLink(token: string, address: unknown, ip: string): Promise<void> {
  const e = await managed(token), to = email(address);
  if (!to) throw new UserError('Add your email address.');
  if (!(await allow('hostlink', ip, 5, 3600))) throw new UserError('Too many emails requested. Try again in an hour.');
  const { rows } = await (await db()).query(
    `update events set host_verified_at = case when host_email = $2 then host_verified_at end, host_email = $2 where id = $1 returning *`, [e.id, to]);
  if (!(await sendHostLink(rows[0]))) throw new UserError('That email couldn’t be sent right now. Your host link still works, so bookmark this page.');
}
export async function verifyHost(token: string, sig: unknown): Promise<boolean> {
  const e = await managed(token);
  if (!e.host_email || !matches('verify', verifyValue(e), sig)) return false;
  await (await db()).query('update events set host_verified_at = coalesce(host_verified_at, now()) where id = $1', [e.id]);
  return true;
}

// ---- Guests ----

export async function guestsOf(eventId: string): Promise<Row[]> {
  return (await (await db()).query('select * from guests where event_id = $1 order by created_at', [eventId])).rows;
}
function guestFields(i: Input) {
  const name = line(i.name, 60), status = String(i.status ?? '');
  if (!['yes', 'maybe', 'no'].includes(status)) throw new UserError('Choose going, maybe or can’t go.');
  if (!name) throw new UserError('Add your name.');
  const plus = Math.trunc(Number(i.plus_ones ?? 0));
  return { name, status, plus: status === 'no' || !(plus > 0) ? 0 : Math.min(plus, 10), email: email(i.email), note: text(i.note, 280) };
}
const isSuppressed = async (address: string) => (await (await db()).query('select 1 from suppressed where email = $1', [address])).rows.length > 0;

export async function rsvp(eventId: string, i: Input, ip: string): Promise<{ token: string; emailed: boolean }> {
  const e = await getEvent(eventId);
  if (!e) throw new UserError('This invite no longer exists.');
  if (e.cancelled_at) throw new UserError('This one’s been called off.');
  const f = guestFields(i);
  if (!(await allow('rsvp', ip, 40, 3600))) throw new UserError('Too many replies from this connection. Try again in an hour.');
  const d = await db();
  const before = (await d.query(
    'select count(*)::int as n, coalesce(bool_or(email = $2), false) as seen from guests where event_id = $1', [e.id, f.email])).rows[0];
  if (before.n >= MAX_GUESTS) throw new UserError('This invite has reached its limit of 500 replies.');
  const g = (await d.query(
    `insert into guests(event_id, name, status, plus_ones, email, note) values ($1,$2,$3,$4,$5,$6) returning *`,
    [e.id, f.name, f.status, f.plus, f.email, f.note])).rows[0];
  // One confirmation per address per event, so nobody can use the form to flood an inbox.
  const emailed = f.email && !before.seen && !(await isSuppressed(f.email)) ? await sendSingle(e, confirmationEmail(e, g)) : false;
  return { token: makeToken('guest', g.id), emailed };
}
export async function guestByToken(token: unknown, purpose: 'guest' | 'unsub' = 'guest'): Promise<Row | null> {
  const id = readToken(purpose, token);
  return id ? (await (await db()).query('select * from guests where id = $1', [id])).rows[0] ?? null : null;
}
export async function changeRsvp(token: string, i: Input): Promise<void> {
  const g = await guestByToken(token);
  if (!g) throw new UserError('This reply no longer exists.');
  const f = guestFields(i);
  await (await db()).query(
    `update guests set name=$2, status=$3, plus_ones=$4, note=$5, updated_at=now(),
       unsubscribed_at = case when email is not distinct from $6 then unsubscribed_at end, email=$6 where id=$1`,
    [g.id, f.name, f.status, f.plus, f.note, f.email]);
}
export async function removeGuest(token: string, guestId: string): Promise<void> {
  const e = await managed(token);
  await (await db()).query('delete from guests where event_id = $1 and id::text = $2', [e.id, guestId]);
}
export async function unsubscribe(token: string, everything: boolean): Promise<boolean> {
  const g = await guestByToken(token, 'unsub');
  if (!g?.email) return false;
  const d = await db();
  await d.query('update guests set unsubscribed_at = now() where event_id = $1 and email = $2', [g.event_id, g.email]);
  if (everything) await d.query('insert into suppressed(email) values ($1) on conflict do nothing', [g.email]);
  return true;
}

// ---- Updates ----

export type Audience = 'coming' | 'all';
/** One row per address: who an update would reach. */
export async function recipients(eventId: string, audience: Audience): Promise<Row[]> {
  return (await (await db()).query(
    `select distinct on (g.email) g.* from guests g
     where g.event_id = $1 and g.email is not null and ($2 = 'all' or g.status <> 'no')
       and not exists (select 1 from guests u where u.event_id = g.event_id and u.email = g.email and u.unsubscribed_at is not null)
       and not exists (select 1 from suppressed s where s.email = g.email)
     order by g.email, g.updated_at desc`, [eventId, audience])).rows;
}

export type BlastResult = { sent: number; total: number; stopped?: 'error' | Scope };
export async function sendUpdate(token: string, i: Input): Promise<BlastResult> {
  const e = await managed(token), body = text(i.body, 2000);
  if (!body) throw new UserError('Write something first.');
  if (!e.own_key_enc && !e.host_verified_at) throw new UserError('Confirm your email first: open the host link we emailed you.');
  const to = await recipients(e.id, i.audience === 'all' ? 'all' : 'coming');
  if (!to.length) throw new UserError('None of these guests left an email.');
  if (!(await allow('blast', e.id, 5, 86400))) throw new UserError('That’s five updates today. Give your guests a breather until tomorrow.');
  const b = (await (await db()).query('insert into blasts(event_id, body, recipients) values ($1,$2,$3) returning *',
    [e.id, body, JSON.stringify(to.map((g) => g.id))])).rows[0];
  const r = await deliver(e, b);
  // Nothing went out because of the allowance: forget it, the host still has the text in the box.
  if (!r.sent && r.stopped && r.stopped !== 'error') await (await db()).query('delete from blasts where id = $1', [b.id]);
  return r;
}
export async function resumeUpdate(token: string, blastId: string): Promise<BlastResult> {
  const e = await managed(token);
  if (!e.own_key_enc && !e.host_verified_at) throw new UserError('Confirm your email first.');
  if (!(await allow('resume', e.id, 20, 86400))) throw new UserError('Too many tries today. Try again tomorrow.');
  const b = (await (await db()).query('select * from blasts where event_id = $1 and id::text = $2', [e.id, blastId])).rows[0];
  if (!b) throw new UserError('That update no longer exists.');
  return deliver(e, b);
}
async function deliver(e: Row, b: Row): Promise<BlastResult> {
  const d = await db();
  const ids = b.recipients as string[], total = ids.length;
  const { rows } = await d.query(
    `select g.* from guests g where g.id = any($1::uuid[]) and g.email is not null and g.unsubscribed_at is null
       and not exists (select 1 from suppressed s where s.email = g.email)`, [ids.slice(b.sent_count)]);
  const todo = ids.slice(b.sent_count).map((id) => rows.find((r) => r.id === id)).filter((g): g is Row => !!g);
  let cursor = 0;
  const r = await sendBulk(e, todo.map((g) => updateEmail(e, g, b.body)), b.id, async (n) => {
    // Advance past the last guest in this batch, including anyone skipped along the way.
    cursor += n;
    await d.query('update blasts set sent_count = $2 where id = $1', [b.id, ids.indexOf(todo[cursor - 1].id) + 1]);
  });
  if (!r.stopped) await d.query('update blasts set sent_count = $2 where id = $1', [b.id, total]);
  return { ...r, total: todo.length };
}

// ---- A host's own Resend key ----

export async function saveOwnKey(token: string, i: Input, ip: string): Promise<void> {
  const e = await managed(token), key = line(i.key, 200), from = email(i.from), to = email(i.test_to) ?? e.host_email;
  if (!/^re_[A-Za-z0-9_]{10,}$/.test(key)) throw new UserError('Resend keys start with “re_”. Copy the whole key.');
  if (!from) throw new UserError('Add the address to send from. It has to be on a domain you’ve verified in Resend.');
  if (!to) throw new UserError('Add an address for the test email.');
  if (!(await allow('ownkey', ip, 10, 3600))) throw new UserError('Too many tries. Wait an hour and try again.');
  const name = e.host_name.replace(/[^\p{L}\p{N} .'’&-]/gu, '').trim();
  const own_from = name ? `"${name}" <${from}>` : from;
  try {
    await sendWith({ key, from: own_from }, {
      to, subject: 'Your Resend key works', text: `Updates for ${e.title} will now send from ${from}.`,
      html: '<p>Your Resend key works. Updates for your invite will now send from this address.</p>',
    });
  } catch (err) {
    throw new UserError(`Resend turned down the test email: ${err instanceof SendError ? err.message : 'unknown error'}`);
  }
  await (await db()).query('update events set own_key_enc = $2, own_from = $3 where id = $1', [e.id, seal(key, e.id), own_from]);
}
export async function removeOwnKey(token: string): Promise<void> {
  const e = await managed(token);
  await (await db()).query('update events set own_key_enc = null, own_from = null where id = $1', [e.id]);
}
export const emailIsOn = (e: Row) => senderFor(e) !== null;
