// Host and guests, start to finish, in headless Chrome against a production build and a fake Resend.
// SHOTS=dir also saves screenshots.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import { chromium } from 'playwright-core';

const PORT = 3218, MAIL = 4598, B = `http://localhost:${PORT}`, SHOTS = process.env.SHOTS;
const sent = [];
const resend = http.createServer((q, r) => { let b = ''; q.on('data', (d) => (b += d)).on('end', () => { sent.push({ path: q.url, key: q.headers.authorization, body: JSON.parse(b) }); r.setHeader('content-type', 'application/json'); r.end('{"id":"x"}'); }); }).listen(MAIL);
const server = spawn('node_modules/.bin/next', ['start', '-p', String(PORT)], { stdio: ['ignore', 'ignore', 'inherit'], env: {
  ...process.env, DATABASE_URL: '', PGLITE_DIR: 'memory://', APP_SECRET: 'e2e-secret-e2e-secret-e2e-secret-e2e', APP_URL: B, RESEND_BASE_URL: `http://localhost:${MAIL}`,
  RESEND_API_KEY: 're_house', RESEND_FROM: 'Come Over <party@example.test>', EMAIL_CAP_EVENT: '10', REPORT_TO: 'owner@example.test', CRON_SECRET: 'cron' } });
let browser;
try {
  for (let i = 0; ; i++) { try { await fetch(B); break; } catch { assert(i < 50, 'server did not start'); await new Promise((r) => setTimeout(r, 200)); } }
  browser = await chromium.launch({ channel: 'chrome' });
  const errors = [];
  const page = async (o = {}) => {
    const c = await browser.newContext({ viewport: { width: 1280, height: 860 }, ...o });
    c.setDefaultTimeout(8000);
    c.on('weberror', (e) => errors.push(String(e.error())));
    c.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    return c.newPage();
  };
  const phone = { viewport: { width: 390, height: 664 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
  const shot = async (p, name, full = false) => { if (SHOTS) { await p.waitForTimeout(400); await p.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: full }); } };
  const batches = () => sent.filter((s) => s.path === '/emails/batch');

  // Host makes an invite. The title is focused on arrival.
  const h = await page();
  await h.goto(`${B}/new?t=supper`);
  await h.waitForFunction(() => document.activeElement?.getAttribute('name') === 'title');
  await h.keyboard.type('Nina’s winter ragù night');
  await h.fill('[name=host_name]', 'Nina'); await h.fill('[name=place]', '14 Alder Street');
  await h.fill('[name=details]', 'Sauce goes on at noon.\nBring bread or a bottle.'); await h.fill('[name=host_email]', 'nina@example.com');
  await shot(h, 'edit');
  await h.click('text=Make the invite'); await h.waitForURL(/\/m\//);
  await shot(h, 'host-new');
  const manage = h.url().split('?')[0], invite = await h.inputValue('[aria-label="Invite link"]');
  assert.match(sent[0].body.subject, /host link/);

  // Guest replies on a phone, and the page remembers them.
  const g = await page(phone);
  await g.goto(invite); await shot(g, 'phone-guest');
  await g.click('.jump'); await g.waitForSelector('.jump', { state: 'detached' });
  await shot(g, 'phone-guest-jumped');
  await g.check('[value=yes]'); await g.fill('[name=name]', 'Sam'); await g.click('[aria-label="One more"]');
  await g.fill('[name=note]', 'Bringing the good bread'); await g.fill('[name=email]', 'sam@example.com');
  await g.click('text=Send your reply'); await g.waitForSelector('.said');
  await g.reload(); assert.equal(await g.textContent('.said'), 'You’re going.');
  assert.equal(await g.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);

  // The emailed link opens the reply, then leaves the address bar clean.
  const other = await page();
  await other.goto(sent.at(-1).body.text.match(/Change your reply: (\S+)/)[1]);
  await other.waitForSelector('.said'); await other.waitForURL(invite);

  for (const [name, status] of [['Priya', 'yes'], ['Marcus', 'maybe'], ['Lou', 'no']]) {
    const p = await page();
    await p.goto(invite); await p.check(`[value=${status}]`); await p.fill('[name=name]', name); await p.fill('[name=email]', `${name.toLowerCase()}@example.com`);
    await p.click('text=Send your reply'); await p.waitForSelector('.said'); await p.context().close();
  }

  // Nothing about limits before the host has confirmed, then the emailed link confirms them.
  await h.goto(manage); assert.equal(await h.getByText(/free emails? left/).count(), 0);
  await h.goto(sent[0].body.text.match(/Open your host page: (\S+)/)[1]); await h.waitForURL(manage);

  // Near the cap (5 of 10 used, 3 to send): a quiet line. Enter in the key dialog must not send the draft.
  await h.reload(); await h.fill('[name=body]', 'Door code is 4418.');
  await h.waitForSelector('.heads-up'); await shot(h, 'near', true);
  await h.click('text=Use your own Resend key');
  await h.fill('[name=key]', 'not-a-key'); await h.fill('[name=from]', 'nina@nina.example'); await h.press('[name=from]', 'Enter');
  await h.waitForSelector('dialog [role=alert]'); await shot(h, 'key');
  assert.equal(await h.inputValue('[name=from]'), 'nina@nina.example', 'a refused key should not wipe the address');
  assert.equal(batches().length, 0, 'Enter in the key dialog sent the update');
  await h.click('dialog >> text=Close');
  await h.click('text=Email 3 guests'); await h.waitForSelector('text=Sent to 3 guests.');
  assert.deepEqual(batches()[0].body.map((m) => m.to[0]), ['marcus@example.com', 'priya@example.com', 'sam@example.com']);

  // Over the cap: nothing sends, until the host adds a key. The draft survives.
  await h.fill('[name=body]', 'Wear layers.'); await h.waitForSelector('.over'); await shot(h, 'over', true);
  await h.click('text=Use your own Resend key');
  await h.fill('[name=key]', 're_mine_1234567890'); await h.fill('[name=from]', 'nina@nina.example'); await h.click('text=Test and save');
  await h.waitForSelector('text=Sending from'); assert.equal(await h.inputValue('[name=body]'), 'Wear layers.');
  await h.click('text=Email 3 guests'); await h.waitForSelector('text=Sent to 3 guests.');
  assert.equal(batches()[1].key, 'Bearer re_mine_1234567890');

  // One-click unsubscribe, as a mail app does it.
  const un = batches()[1].body[0].headers['List-Unsubscribe'].slice(1, -1);
  assert.equal((await fetch(un, { method: 'POST' })).status, 200);
  await h.reload(); assert.match(await h.textContent('[name=audience] option'), /2 with email/);

  const og = await fetch((await (await fetch(invite)).text()).match(/og:image" content="([^"]+)/)[1]);
  assert.equal(og.headers.get('content-type'), 'image/png');

  // Cleanup needs its secret.
  assert.equal((await fetch(`${B}/api/cleanup`)).status, 404);
  assert.deepEqual(await (await fetch(`${B}/api/cleanup`, { headers: { authorization: 'Bearer cron' } })).json(), { deleted: 0 });

  if (SHOTS) {
    const m = await page(phone);
    await m.goto(`${B}/new?t=cake`); await shot(m, 'phone-new', true);
    await m.goto(manage); await shot(m, 'phone-host', true);
    for (const t of ['mirrorball', 'cake', 'picnic', 'martini', 'house', 'midnight', 'plain']) {
      await h.goto(`${manage}/edit`); await h.locator('.swatches label').nth(['supper', 'mirrorball', 'cake', 'picnic', 'martini', 'house', 'midnight', 'plain'].indexOf(t)).click();
      await h.click('text=Save changes'); await h.waitForURL(manage);
      const p = await page(); await p.goto(invite); await p.check('[value=yes]'); await shot(p, `guest-${t}`); await p.context().close();
    }
  }
  // A guest reports the invite, and the owner's emailed link takes it down.
  await other.goto(invite); await other.click('text=Report this invite'); await other.fill('[name=reason]', 'This is a scam.');
  await shot(other, 'report'); await other.click('text=Send the report'); await other.waitForSelector('[role=status]');
  assert.deepEqual(sent.at(-1).body.to, ['owner@example.test']);
  const down = sent.at(-1).body.text.match(/Take it down: (\S+)/)[1];
  await other.goto(B); assert.equal(await other.getAttribute('footer a', 'href'), 'https://twitter.com/simitpatel'); await shot(other, 'home', true);
  await other.goto(down); await other.click('button'); await other.waitForSelector('[role=status]');
  assert.deepEqual(errors, []);
  assert.equal((await fetch(invite)).status, 404);
  console.log('e2e passed');
} finally {
  await browser?.close(); server.kill(); resend.close();
}
