'use server';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import * as core from '@/lib/core';
import { ipOf } from '@/lib/limit';

export type State = { error?: string; ok?: string; [k: string]: unknown };
const ip = async () => ipOf(await headers());
const fields = (f: FormData) => Object.fromEntries(f) as core.Input;

/** Show people the messages meant for them; log the rest and stay vague. */
async function attempt(fn: () => Promise<State>): Promise<State> {
  try { return await fn(); } catch (e) {
    if (e instanceof core.UserError) return { error: e.message };
    console.error(e);
    return { error: 'Something went wrong on our side. Try again in a minute.' };
  }
}
const manage = (token: string, fn: () => Promise<unknown>, ok = '') => attempt(async () => { await fn(); revalidatePath(`/m/${token}`); return { ok }; });

export async function create(_: State, f: FormData): Promise<State> {
  const r = await attempt(async () => ({ made: await core.createEvent(fields(f), await ip()) }));
  if ('made' in r && r.made) {
    const m = r.made as { token: string; emailed: boolean };
    redirect(`/m/${m.token}?new=${m.emailed ? 'emailed' : '1'}`);
  }
  return r;
}
export async function update(token: string, _: State, f: FormData): Promise<State> {
  const r = await manage(token, () => core.updateEvent(token, fields(f)));
  if (!r.error) redirect(`/m/${token}`);
  return r;
}
export async function reply(invite: string, token: string | null, _: State, f: FormData): Promise<State> {
  return attempt(async () => {
    if (token) { await core.changeRsvp(invite, token, fields(f)); revalidatePath(`/e/${invite}`); return { ok: 'changed', token }; }
    const r = await core.rsvp(invite, fields(f), await ip());
    revalidatePath(`/e/${invite}`);
    return { ok: 'saved', ...r };
  });
}
export async function loadReply(invite: string, token: string) {
  const e = await core.getEvent(invite), g = e && (await core.guestByLink(e, token));
  return g ? { name: g.name, status: g.status, plus_ones: g.plus_ones, email: g.email ?? '', note: g.note } : null;
}
export async function verify(token: string, sig: string) { return manage(token, () => core.verifyHost(token, sig)); }
export async function emailLink(token: string, _: State, f: FormData): Promise<State> {
  return manage(token, async () => core.emailHostLink(token, f.get('email'), await ip()), 'Sent. Open the link in that email to finish.');
}
export async function cancel(token: string, on: boolean) { return manage(token, () => core.setCancelled(token, on)); }
export async function destroy(token: string): Promise<State> {
  const r = await manage(token, () => core.deleteEvent(token));
  if (!r.error) redirect('/?deleted=1');
  return r;
}
export async function dropGuest(token: string, id: string) { return manage(token, () => core.removeGuest(token, id)); }
export async function blast(token: string, _: State, f: FormData): Promise<State> {
  return attempt(async () => { const result = await core.sendUpdate(token, fields(f)); revalidatePath(`/m/${token}`); return { result }; });
}
export async function resume(token: string, id: string): Promise<State> {
  return attempt(async () => { const result = await core.resumeUpdate(token, id); revalidatePath(`/m/${token}`); return { result }; });
}
export async function ownKey(token: string, _: State, f: FormData): Promise<State> {
  const r = await manage(token, async () => core.saveOwnKey(token, fields(f), await ip()));
  // Give back what they typed, except the key itself.
  return r.error ? { ...r, from: f.get('from'), test_to: f.get('test_to') } : r;
}
export async function dropKey(token: string) { return manage(token, () => core.removeOwnKey(token)); }
export async function stopEmails(token: string, _: State, f: FormData): Promise<State> {
  return attempt(async () => (await core.unsubscribe(token, f.get('all') === '1')) ? { ok: 'done' } : { error: 'This link doesn’t work. Check that you copied all of it.' });
}
export async function sendReport(invite: string, _: State, f: FormData): Promise<State> {
  return attempt(async () => { await core.report(invite, f.get('reason'), await ip()); return { ok: 'sent' }; });
}
export async function remove(token: string, _: State): Promise<State> {
  return attempt(async () => (await core.takeDown(token)) ? { ok: 'done' } : { error: 'This takedown link doesn’t work.' });
}
