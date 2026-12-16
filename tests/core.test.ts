import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as core from '@/lib/core';
import { db } from '@/lib/db';
import { allowanceNotice } from '@/lib/notice';
import { allowance } from '@/lib/mail';
import { makeToken, readToken, seal, sign, unseal } from '@/lib/secrets';

type Sent = { path: string; key: string; idem?: string; body: any };
let sent: Sent[] = [];
let respond: (s: Sent) => Response = () => Response.json({ id: 'x' });
const emails = () => sent.flatMap((s) => (Array.isArray(s.body) ? s.body : [s.body]));

beforeEach(async () => {
  sent = []; respond = () => Response.json({ id: 'x' });
  vi.stubEnv('RESEND_API_KEY', 're_house'); vi.stubEnv('RESEND_FROM', 'Come Over <party@example.test>');
  vi.stubEnv('EMAIL_CAP_EVENT', '100'); vi.stubEnv('EMAIL_CAP_DAY', '1000'); vi.stubEnv('EMAIL_CAP_MONTH', '1000');
  vi.stubGlobal('fetch', async (url: string, init: any) => {
    const s = { path: new URL(url).pathname, key: init.headers.Authorization.slice(7), idem: init.headers['Idempotency-Key'], body: JSON.parse(init.body) };
    sent.push(s);
    return respond(s);
  });
  await (await db()).query('truncate events, guests, blasts, suppressed, counters cascade');
});

const base = { template: 'supper', title: 'Red sauce', host_name: 'Nina', tz: 'America/New_York', starts: '2027-01-10T18:00', show_guests: 'on' };
const make = async (over = {}) => core.createEvent({ ...base, ...over }, 'ip');
async function verified(over = {}) {
  const e = await make({ host_email: 'nina@x.com', ...over });
  await core.verifyHost(e.token, sign('verify', `${e.id}:nina@x.com`));
  sent = [];
  return e;
}
const addGuests = async (id: string, n: number) => (await db()).query(
  `insert into guests(event_id, name, status, email) select $1, 'G'||i, 'yes', 'g'||lpad(i::text,4,'0')||'@x.com' from generate_series(1,$2::int) i`, [id, n]);

describe('events', () => {
  it('needs no email at all, and sends none', async () => {
    const e = await make();
    expect(e.emailed).toBe(false);
    expect(sent).toHaveLength(0);
    expect((await core.managed(e.token)).title).toBe('Red sauce');
  });
  it('rejects forged, truncated and cross-purpose host links', async () => {
    const e = await make();
    for (const t of [e.id, `${e.id}.`, e.token.slice(0, -1), makeToken('guest', e.id), undefined]) await expect(core.managed(t)).rejects.toThrow(core.UserError);
  });
  it('validates dates and templates', async () => {
    await expect(make({ starts: 'soon' })).rejects.toThrow('date');
    await expect(make({ ends: '2027-01-10T17:00' })).rejects.toThrow('after the start');
    await expect(make({ template: 'nope' })).rejects.toThrow('design');
  });
  it('limits invites per connection', async () => {
    for (let i = 0; i < 10; i++) await make();
    await expect(make()).rejects.toThrow('one hour');
    await expect(core.createEvent(base, 'other')).resolves.toBeTruthy();
  });
  it('deletes guests along with the event', async () => {
    const e = await make();
    await core.rsvp(e.id, { name: 'A', status: 'yes' }, 'ip');
    await core.deleteEvent(e.token);
    expect((await (await db()).query('select * from guests')).rows).toHaveLength(0);
  });
});

describe('replies', () => {
  it('takes just a name', async () => {
    const e = await make();
    const r = await core.rsvp(e.id, { name: ' Sam ', status: 'yes', plus_ones: '2' }, 'ip');
    expect(await core.guestByToken(r.token)).toMatchObject({ name: 'Sam', plus_ones: 2, email: null });
    expect(sent).toHaveLength(0);
  });
  it('can be changed with the guest link only', async () => {
    const e = await make();
    const r = await core.rsvp(e.id, { name: 'Sam', status: 'yes', plus_ones: 3 }, 'ip');
    await core.changeRsvp(r.token, { name: 'Sam', status: 'no', plus_ones: 3 });
    expect(await core.guestByToken(r.token)).toMatchObject({ status: 'no', plus_ones: 0 });
    await expect(core.changeRsvp(readToken('guest', r.token)!, { name: 'x', status: 'no' })).rejects.toThrow();
  });
  it('confirms by email once per address, however many times the form is sent', async () => {
    const e = await make();
    for (let i = 0; i < 3; i++) await core.rsvp(e.id, { name: 'Sam', status: 'yes', email: 'Sam@X.com' }, 'ip');
    expect(emails()).toHaveLength(1);
    expect(emails()[0]).toMatchObject({ to: ['sam@x.com'], from: 'Come Over <party@example.test>' });
    expect(emails()[0].headers['List-Unsubscribe']).toContain('https://example.test/u/');
  });
  it('is saved even when email fails or is switched off', async () => {
    const e = await make();
    respond = () => Response.json({ message: 'no' }, { status: 500 });
    expect((await core.rsvp(e.id, { name: 'A', status: 'yes', email: 'a@x.com' }, 'ip')).emailed).toBe(false);
    vi.stubEnv('RESEND_FROM', '');
    expect((await core.rsvp(e.id, { name: 'B', status: 'yes', email: 'b@x.com' }, 'ip')).emailed).toBe(false);
    expect(await core.guestsOf(e.id)).toHaveLength(2);
  });
  it('closes when the event is cancelled', async () => {
    const e = await make();
    await core.setCancelled(e.token, true);
    await expect(core.rsvp(e.id, { name: 'A', status: 'yes' }, 'ip')).rejects.toThrow('called off');
  });
  it('escapes names in email HTML and keeps subjects on one line', async () => {
    const e = await make({ title: 'Hi\r\nBcc: z@z.com <b>', host_name: '<script>x' });
    await core.rsvp(e.id, { name: 'A', status: 'yes', email: 'a@x.com' }, 'ip');
    expect(emails()[0].html).not.toMatch(/<script>|<b>/);
    expect(emails()[0].subject).not.toMatch(/[\r\n]/);
  });
});

describe('updates', () => {
  it('need a confirmed host email, and the confirmation is tied to that address', async () => {
    const e = await make({ host_email: 'nina@x.com' });
    await addGuests(e.id, 1);
    await expect(core.sendUpdate(e.token, { body: 'hi' })).rejects.toThrow('Confirm');
    expect(await core.verifyHost(e.token, sign('verify', `${e.id}:other@x.com`))).toBe(false);
    expect(await core.verifyHost(e.token, sign('verify', `${e.id}:nina@x.com`))).toBe(true);
    await core.emailHostLink(e.token, 'new@x.com', 'ip');
    await expect(core.sendUpdate(e.token, { body: 'hi' })).rejects.toThrow('Confirm');
  });
  it('reach each address once, skipping declines, unsubscribes and suppressed people', async () => {
    const e = await verified();
    const add = (name: string, status = 'yes') => core.rsvp(e.id, { name, status, email: `${name}@x.com` }, 'ip');
    await add('dup'); await add('dup'); await add('no', 'no'); await add('gone'); await add('never'); await core.rsvp(e.id, { name: 'anon', status: 'yes' }, 'ip');
    const tok = async (n: string) => makeToken('unsub', (await core.guestsOf(e.id)).find((g) => g.name === n)!.id);
    await core.unsubscribe(await tok('gone'), false);
    await core.unsubscribe(await tok('never'), true);
    sent = [];
    expect(await core.sendUpdate(e.token, { body: 'Bring ice' })).toEqual({ sent: 1, total: 1 });
    expect(emails().map((m) => m.to[0])).toEqual(['dup@x.com']);
    sent = [];
    await core.sendUpdate(e.token, { body: 'Bring ice', audience: 'all' });
    expect(emails().map((m) => m.to[0]).sort()).toEqual(['dup@x.com', 'no@x.com']);
    // Suppression follows the person to other invites.
    const other = await make(); sent = [];
    await core.rsvp(other.id, { name: 'never', status: 'yes', email: 'never@x.com' }, 'ip');
    expect(sent).toHaveLength(0);
  });
  it('resume after a failed batch without emailing anyone twice', async () => {
    vi.stubEnv('EMAIL_CAP_EVENT', '1000');
    const e = await verified();
    await addGuests(e.id, 250);
    let calls = 0;
    respond = () => (++calls === 2 ? Response.json({ message: 'x' }, { status: 500 }) : Response.json({}));
    expect(await core.sendUpdate(e.token, { body: 'hi' })).toMatchObject({ sent: 100, stopped: 'error' });
    expect((await allowance(await core.managed(e.token))).eventUsed).toBe(101); // 100 sent + the host link
    const b = (await (await db()).query('select * from blasts')).rows[0];
    expect(b.sent_count).toBe(100);
    const ok = new Set(sent[0].body.map((m: any) => m.to[0]));
    sent = [];
    expect(await core.resumeUpdate(e.token, b.id)).toEqual({ sent: 150, total: 150 });
    expect(emails().some((m) => ok.has(m.to[0]))).toBe(false);
  });
});

describe('the email allowance', () => {
  it('stops an update that would cross the event cap, and sends none of it', async () => {
    vi.stubEnv('EMAIL_CAP_EVENT', '10');
    const e = await verified(); // the host link used 1
    await addGuests(e.id, 10);
    expect(await core.sendUpdate(e.token, { body: 'hi' })).toMatchObject({ sent: 0, stopped: 'event' });
    expect(sent).toHaveLength(0);
    expect(await allowance(await core.managed(e.token))).toMatchObject({ left: 9 });
    expect((await (await db()).query('select * from blasts')).rows).toHaveLength(0);
  });
  it('holds across simultaneous sends', async () => {
    vi.stubEnv('EMAIL_CAP_EVENT', '25');
    const e = await verified();
    await addGuests(e.id, 10);
    const rs = await Promise.all([1, 2, 3, 4].map(() => core.sendUpdate(e.token, { body: 'hi' })));
    expect(rs.filter((r) => r.sent === 10)).toHaveLength(2);
    expect(emails()).toHaveLength(20);
  });
  it('keeps a fifth of the daily cap for confirmations', async () => {
    vi.stubEnv('EMAIL_CAP_DAY', '10');
    const e = await verified();
    await addGuests(e.id, 8);
    expect(await core.sendUpdate(e.token, { body: 'hi' })).toMatchObject({ stopped: 'day' });
    expect((await core.rsvp(e.id, { name: 'Z', status: 'yes', email: 'z@x.com' }, 'ip')).emailed).toBe(true);
  });
  it('treats a cap of 0 as 0', async () => {
    vi.stubEnv('EMAIL_CAP_MONTH', '0');
    const e = await make({ host_email: 'nina@x.com' });
    expect(e.emailed).toBe(false);
    expect(sent).toHaveLength(0);
  });
  it('says nothing until an update comes close', () => {
    const r = { left: 90, scope: 'event' as const, eventUsed: 10, eventCap: 100 };
    expect(allowanceNotice(0, { ...r, left: 0 })).toEqual({ level: 'none' });
    expect(allowanceNotice(20, r)).toEqual({ level: 'none' });
    expect(allowanceNotice(50, r)).toEqual({ level: 'near', leftAfter: 40 });
    expect(allowanceNotice(91, r)).toEqual({ level: 'over', needed: 91, left: 90, scope: 'event' });
  });
});

describe('a host’s own Resend key', () => {
  const key = 're_hostkey_1234567890';
  it('is tested, stored encrypted, then used in place of ours and past our caps', async () => {
    vi.stubEnv('EMAIL_CAP_EVENT', '5');
    const e = await make();
    await addGuests(e.id, 20);
    await core.saveOwnKey(e.token, { key, from: 'nina@nina.com', test_to: 'nina@x.com' }, 'ip');
    expect(sent[0]).toMatchObject({ key, body: { to: ['nina@x.com'], from: '"Nina" <nina@nina.com>' } });
    const row = await core.managed(e.token);
    expect(row.own_key_enc).not.toContain('hostkey');
    sent = [];
    expect(await core.sendUpdate(e.token, { body: 'hi' })).toEqual({ sent: 20, total: 20 });
    expect(sent.every((s) => s.key === key)).toBe(true);
    expect((await (await db()).query(`select * from counters where key like 'email:%'`)).rows).toHaveLength(0);
  });
  it('is not saved when Resend refuses it', async () => {
    const e = await make();
    respond = () => Response.json({ message: 'The nina.com domain is not verified.' }, { status: 403 });
    await expect(core.saveOwnKey(e.token, { key, from: 'nina@nina.com', test_to: 'n@x.com' }, 'ip')).rejects.toThrow('not verified');
    expect((await core.managed(e.token)).own_key_enc).toBeNull();
  });
  it('can only be opened for the event it belongs to', () => {
    expect(unseal(seal(key, 'a'), 'a')).toBe(key);
    expect(() => unseal(seal(key, 'a'), 'b')).toThrow();
  });
});
