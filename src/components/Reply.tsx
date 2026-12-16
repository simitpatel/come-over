'use client';
import { useActionState, useEffect, useRef, useState } from 'react';
import { loadReply, reply, type State } from '@/app/actions';

type Guest = { name: string; status: string; plus_ones: number; email: string; note: string };
const CHOICES = [['yes', 'Going'], ['maybe', 'Maybe'], ['no', 'Can’t go']] as const;
const SAID: Record<string, string> = { yes: 'You’re going.', maybe: 'You’re a maybe.', no: 'You can’t make it.' };

export function Reply({ eventId, host, emailOn, initial }: { eventId: string; host: string; emailOn: boolean; initial: { token: string; guest: Guest } | null }) {
  const slot = `come-over:reply:${eventId}`;
  const [token, setToken] = useState(initial?.token ?? null);
  const [g, setG] = useState<Guest>(initial?.guest ?? { name: '', status: '', plus_ones: 0, email: '', note: '' });
  const [editing, setEditing] = useState(!initial);
  const [state, submit, pending] = useActionState(async (s: State, f: FormData) => {
    const r = await reply(eventId, token, s, f);
    if (r.token) {
      setToken(r.token as string); setEditing(false);
      try { localStorage.setItem(slot, r.token as string); } catch {}
    }
    return r;
  }, {} as State);

  useEffect(() => {
    if (initial) {
      // Keep this guest's private link out of the address bar, so sharing the page shares only the invite.
      try { localStorage.setItem(slot, initial.token); } catch {}
      history.replaceState(null, '', location.pathname);
      return;
    }
    let saved: string | null = null;
    try { saved = localStorage.getItem(slot); } catch {}
    if (saved) loadReply(eventId, saved).then((found) => { if (found) { setToken(saved); setG(found); setEditing(false); } });
  }, [eventId, initial, slot]);
  // On a phone the buttons start below the art, so offer a way down until they're on screen.
  const form = useRef<HTMLFormElement>(null);
  const [below, setBelow] = useState(false);
  useEffect(() => {
    if (!form.current) return setBelow(false);
    const o = new IntersectionObserver(([x]) => setBelow(!x.isIntersecting && x.boundingClientRect.top > 0));
    o.observe(form.current);
    return () => o.disconnect();
  }, [editing]);
  const set = (p: Partial<Guest>) => setG((x) => ({ ...x, ...p }));

  if (!editing) return (
    <section className="reply" aria-live="polite">
      <p className="said">{SAID[g.status]}</p>
      <p>{host} has your reply{g.status !== 'no' && g.plus_ones > 0 ? `, plus ${g.plus_ones}` : ''}. {state.emailed ? 'We emailed you a link to change it.' : 'Come back to this page on this device to change it.'}</p>
      <button type="button" className="button quiet" onClick={() => setEditing(true)}>Change your reply</button>
    </section>
  );
  return (
    <form action={submit} className="reply" ref={form}>
      {below && <button type="button" className="button jump" onClick={() => form.current?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })}>Reply</button>}
      <fieldset className="choices">
        <legend className="sr">Can you come?</legend>
        {CHOICES.map(([v, label]) => <label key={v}><input type="radio" name="status" value={v} required checked={g.status === v} onChange={() => set({ status: v })} /><span>{label}</span></label>)}
      </fieldset>
      {g.status && <div className="reply-more">
        <label className="field"><span>Your name</span><input name="name" required maxLength={60} autoComplete="name" value={g.name} onChange={(e) => set({ name: e.target.value })} /></label>
        {g.status !== 'no' && <div className="field stepper"><span id="plus">Bringing anyone?</span>
          <div role="group" aria-labelledby="plus">
            <button type="button" aria-label="One fewer" disabled={g.plus_ones < 1} onClick={() => set({ plus_ones: g.plus_ones - 1 })}>−</button>
            <output>{g.plus_ones ? `+${g.plus_ones}` : 'Just me'}</output>
            <button type="button" aria-label="One more" disabled={g.plus_ones > 9} onClick={() => set({ plus_ones: g.plus_ones + 1 })}>+</button>
          </div><input type="hidden" name="plus_ones" value={g.plus_ones} /></div>}
        <label className="field"><span>Note for {host} (optional)</span><input name="note" maxLength={280} value={g.note} onChange={(e) => set({ note: e.target.value })} /></label>
        {emailOn && <label className="field"><span>Email (optional)</span><input type="email" name="email" autoComplete="email" value={g.email} onChange={(e) => set({ email: e.target.value })} /><small>Only for news about this event.</small></label>}
        {state.error && <p role="alert" className="error">{state.error}</p>}
        <button className="button" disabled={pending}>{pending ? 'Sending' : token ? 'Save your reply' : 'Send your reply'}</button>
      </div>}
    </form>
  );
}
