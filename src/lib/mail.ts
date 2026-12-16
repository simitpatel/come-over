import { createHash } from 'node:crypto';
// Email through Resend: on Come Over's key within the shared allowance, or on the host's own key.
import type { Row } from './db';
import { reserve, remaining } from './budget';
import type { Remaining, Scope } from './notice';
import { makeToken, sign } from './secrets';
import { dayLine, timeLine } from './time';
import { TEMPLATES, type TemplateId } from './templates';

export const appUrl = () => (process.env.APP_URL ?? 'http://localhost:3000').replace(/\/$/, '');
export interface Message { to: string; subject: string; html: string; text: string; headers?: Record<string, string> }
interface Sender { key: string; from: string; own: boolean }

export function houseSender(): Sender | null {
  const key = process.env.RESEND_API_KEY, from = process.env.RESEND_FROM;
  return key && from ? { key, from, own: false } : null;
}
/** For updates. A host's own key only opens with the host link, so everything else goes on ours. */
const updateSender = (event: Row): Sender | null => (event.own ? { ...event.own, own: true } : houseSender());

export class SendError extends Error { constructor(public status: number, message: string) { super(message); } }

async function post(path: string, sender: Pick<Sender, 'key'>, body: unknown, idempotencyKey?: string) {
  let res: Response;
  try {
    res = await fetch(`${process.env.RESEND_BASE_URL ?? 'https://api.resend.com'}${path}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${sender.key}`, 'Content-Type': 'application/json', ...(idempotencyKey && { 'Idempotency-Key': idempotencyKey }) },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new SendError(0, 'Could not reach Resend.');
  }
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new SendError(res.status, String(data?.message ?? `Resend error ${res.status}`));
  }
}
export const sendWith = (s: { key: string; from: string }, m: Message) => post('/emails', s, { from: s.from, ...m, to: [m.to] });

/** One transactional email. Never throws: a reply or an event is saved whether or not email goes out. */
export async function sendSingle(event: Row, m: Message): Promise<boolean> {
  const s = houseSender();
  if (!s) return false;
  const slot = await reserve(event.id, 1, 'single');
  if (!slot.ok) return false;
  try {
    await sendWith(s, m);
    return true;
  } catch (e) {
    console.error('email failed', e instanceof SendError ? e.status : 'unknown');
    if (e instanceof SendError && e.status) await slot.refund(1);
    return false;
  }
}

export async function allowance(event: Row): Promise<Remaining> {
  const s = updateSender(event);
  if (s?.own) return { left: Number.MAX_SAFE_INTEGER, scope: 'event', eventUsed: 0, eventCap: Number.MAX_SAFE_INTEGER };
  const r = await remaining(event.id);
  return s ? r : { ...r, left: 0, scope: 'off' };
}

export const BATCH = 100;
export type BulkResult = { sent: number; stopped?: 'error' | Scope };
/** Send in batches of 100, reporting each batch as it lands so a failed run can resume. */
export async function sendBulk(event: Row, messages: Message[], idempotency: string, onSent: (n: number) => Promise<void>): Promise<BulkResult> {
  const s = updateSender(event);
  if (!s) return { sent: 0, stopped: 'off' };
  const slot = s.own ? null : await reserve(event.id, messages.length, 'blast');
  if (slot && !slot.ok) return { sent: 0, stopped: slot.scope };
  let sent = 0;
  for (let i = 0; i < messages.length; i += BATCH) {
    const chunk = messages.slice(i, i + BATCH);
    try {
      await post('/emails/batch', s, chunk.map((m) => ({ from: s.from, ...m, to: [m.to] })), createHash('sha256').update([idempotency, ...chunk.map((m) => m.to)].join('\n')).digest('hex'));
    } catch (e) {
      console.error('batch failed', e instanceof SendError ? e.status : 'unknown');
      if (slot?.ok) await slot.refund(messages.length - sent);
      return { sent, stopped: 'error' };
    }
    sent += chunk.length;
    await onSent(chunk.length);
  }
  return { sent };
}

// ---- What the emails say ----

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim();

function layout(event: Row, o: { heading: string; body: string; cta: string; href: string; foot: string }): Pick<Message, 'html' | 'text'> {
  const t = TEMPLATES[event.template as TemplateId] ?? TEMPLATES.plain;
  const when = `${dayLine(event.starts_at, event.tz)}, ${timeLine(event.starts_at, event.ends_at, event.tz)}`;
  const para = (s: string) => s.split(/\n{2,}/).map((p) => `<p style="margin:0 0 16px">${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
  return {
    html: `<!doctype html><html><body style="margin:0;background:${t.page};padding:32px 16px;font-family:Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" style="max-width:520px;margin:0 auto;background:#fff;border-collapse:collapse">
${t.art ? `<tr><td><img src="${appUrl()}/art/${t.id}-email.jpg" width="520" alt="" style="display:block;width:100%;height:auto"></td></tr>` : ''}
<tr><td style="padding:32px;color:#1a1a1a;font-size:16px;line-height:1.55">
<h1 style="font-size:24px;line-height:1.25;margin:0 0 16px">${esc(o.heading)}</h1>
${para(o.body)}
<p style="margin:0 0 24px;padding:16px 0 0;border-top:1px solid #ddd"><strong>${esc(event.title)}</strong><br>${esc(when)}${event.place ? `<br>${esc(event.place)}` : ''}</p>
<a href="${o.href}" style="display:inline-block;background:#1a1a1a;color:#fff;padding:12px 20px;text-decoration:none;font-weight:bold">${esc(o.cta)}</a>
</td></tr></table>
<p style="max-width:520px;margin:16px auto 0;font-size:12px;line-height:1.5;color:${t.ink}">${o.foot}</p></body></html>`,
    text: `${o.heading}\n\n${o.body}\n\n${event.title}\n${when}${event.place ? `\n${event.place}` : ''}\n\n${o.cta}: ${o.href}\n\n${o.foot.replace(/<a href="([^"]+)"[^>]*>([^<]+)<\/a>/g, '$2: $1')}`,
  };
}

function guestExtras(event: Row, guest: Row) {
  // The token carries a keyed hash of the address, so "stop everything" works without our knowing it.
  const unsub = `${appUrl()}/u/${makeToken('unsub', `${guest.id}.${sign('never-email', guest.email)}`)}`;
  return {
    href: `${appUrl()}/e/${event.invite}?r=${guest.secret}`,
    foot: `You left your email when you replied to ${esc(event.host_name)}’s invite. <a href="${unsub}" style="color:inherit">Stop these emails</a>`,
    headers: { 'List-Unsubscribe': `<${unsub}/one-click>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
  };
}

export function hostLinkEmail(event: Row, verifySig: string): Message {
  return {
    to: event.host_email,
    subject: oneLine(`Your host link for ${event.title}`),
    ...layout(event, {
      heading: 'Your invite is ready', cta: 'Open your host page', href: `${appUrl()}/m/${event.host}?v=${verifySig}`,
      body: 'Keep this email. The button below is how you see replies, change details and message your guests. Anyone with the link can do the same, so don’t forward it.',
      foot: 'Someone entered this address when making an invite on Come Over. If that wasn’t you, ignore this email.',
    }),
  };
}
export function confirmationEmail(event: Row, guest: Row): Message {
  const x = guestExtras(event, guest);
  const heading = { yes: 'You’re going', maybe: 'You’re a maybe', no: 'You can’t make it' }[guest.status as 'yes' | 'maybe' | 'no'];
  return { to: guest.email, subject: oneLine(`${heading}: ${event.title}`), headers: x.headers,
    ...layout(event, { heading, body: `${event.host_name} has your reply. If plans change, change it here.`, cta: 'Change your reply', href: x.href, foot: x.foot }) };
}
export function updateEmail(event: Row, guest: Row, body: string): Message {
  const x = guestExtras(event, guest);
  return { to: guest.email, subject: oneLine(`Update from ${event.host_name}: ${event.title}`), headers: x.headers,
    ...layout(event, { heading: `${event.host_name} sent an update`, body, cta: 'See the invite', href: x.href, foot: x.foot }) };
}

export function reportEmail(to: string, event: Row, reason: string): Message {
  const link = `${appUrl()}/e/${event.invite}`, remove = `${appUrl()}/takedown/${makeToken('takedown', event.id)}`;
  const body = `${reason}\n\nThe invite: ${link}\nTake it down: ${remove}`;
  return { to, subject: 'An invite was reported', text: body, html: `<p>${esc(reason).replace(/\n/g, '<br>')}</p><p><a href="${link}">See the invite</a></p><p><a href="${remove}">Take it down</a></p>` };
}
