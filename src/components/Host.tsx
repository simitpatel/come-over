'use client';
import { useActionState, useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { blast, cancel, destroy, dropGuest, dropKey, emailLink, ownKey, resume, verify, type State } from '@/app/actions';
import { allowanceNotice, type Remaining } from '@/lib/notice';

export function Remember({ token, title, sig }: { token: string; title: string; sig?: string }) {
  const router = useRouter();
  useEffect(() => {
    try {
      const list = JSON.parse(localStorage.getItem('come-over:hosting') ?? '[]').filter((x: any) => x.token !== token);
      localStorage.setItem('come-over:hosting', JSON.stringify([{ token, title }, ...list].slice(0, 30)));
    } catch {}
    if (sig) verify(token, sig).then(() => router.replace(`/m/${token}`));
  }, [token, title, sig, router]);
  return null;
}

function Copy({ text, label, quiet }: { text: string; label: string; quiet?: boolean }) {
  const [said, setSaid] = useState('');
  return <button type="button" className={`button ${quiet ? 'quiet' : ''}`} onClick={async () => {
    try { await navigator.clipboard.writeText(text); setSaid('Copied'); } catch { setSaid('Select the link and copy it'); }
    setTimeout(() => setSaid(''), 2000);
  }}><span aria-live="polite">{said || label}</span></button>;
}

export function Share({ url, message }: { url: string; message: string }) {
  const [can, setCan] = useState(false);
  useEffect(() => setCan('share' in navigator), []);
  return <div className="share">
    <input readOnly value={url} aria-label="Invite link" onFocus={(e) => e.target.select()} />
    <Copy text={url} label="Copy link" />
    <Copy text={message} label="Copy with a message" quiet />
    {can && <button type="button" className="button quiet" onClick={() => navigator.share({ text: message }).catch(() => {})}>Share</button>}
  </div>;
}

interface ComposerProps { token: string; host: string; url: string; counts: { coming: number; all: number }; left: Remaining; canSend: boolean; own: string | null; hostEmail: string | null }
export function Composer({ token, host, url, counts, left, canSend, own, hostEmail }: ComposerProps) {
  const [body, setBody] = useState('');
  const [audience, setAudience] = useState<'coming' | 'all'>('coming');
  const [state, submit, pending] = useActionState(async (s: State, f: FormData) => {
    const r = await blast(token, s, f);
    if ((r.result as any)?.sent && !(r.result as any).stopped) setBody('');
    return r;
  }, {} as State);
  const n = counts[audience];
  const notice = allowanceNotice(n, left);
  const result = state.result as { sent: number; total: number; stopped?: string } | undefined;
  const people = (k: number) => `${k} ${k === 1 ? 'guest' : 'guests'}`;
  const why = notice.level !== 'over' ? '' : notice.scope === 'off' ? 'Come Over can’t send email right now.'
    : notice.scope === 'event' ? `This would email ${people(notice.needed)}, and your invite has ${notice.left} free ${notice.left === 1 ? 'email' : 'emails'} left.`
    : `This would email ${people(notice.needed)}, and Come Over has ${notice.left} free ${notice.left === 1 ? 'email' : 'emails'} left to share ${notice.scope === 'day' ? 'today. The count resets at midnight UTC.' : 'this month.'}`;

  if (!counts.all && !body) return <p>When guests leave an email, you can message them all from here. Until then, the group chat is your best bet.</p>;
  return <>
    <form action={submit} className="composer">
      <label className="field"><span>Message</span><textarea name="body" rows={4} maxLength={2000} required value={body} onChange={(e) => setBody(e.target.value)} placeholder="Door code is 4418. Bring a coat, we’ll be outside." /></label>
      <label className="field"><span>Send to</span><select name="audience" value={audience} onChange={(e) => setAudience(e.target.value as 'coming' | 'all')}>
        <option value="coming">Going and maybe ({counts.coming} with email)</option><option value="all">Everyone who replied ({counts.all} with email)</option></select></label>
      {notice.level === 'near' && canSend && <p className="heads-up">After this one you’ll have {notice.leftAfter} free {notice.leftAfter === 1 ? 'email' : 'emails'} left. Reply confirmations use them too. <OwnKeyToggle token={token} hostEmail={hostEmail} /></p>}
      {state.error && <p role="alert" className="error">{state.error}</p>}
      {result && (result.stopped || !body) && <p role="status" className={result.stopped ? 'error' : 'good'}>{!result.stopped ? `Sent to ${people(result.sent)}.` : result.stopped === 'error' ? `Sent to ${result.sent} of ${result.total}. Resend stopped partway, and you can finish it below.` : 'That would go past the free emails left, so nothing was sent.'}</p>}
      {canSend && notice.level !== 'over' && <div className="actions"><button className="button" disabled={pending || !n || !body.trim()}>{pending ? 'Sending' : `Email ${people(n)}`}</button>
        {body.trim() && <Copy text={`${body.trim()}\n${url}`} label="Copy for the group chat" quiet />}</div>}
    </form>
    {notice.level === 'over' && <div className="over"><p><strong>{why}</strong></p>
      <p>You can copy the message into your group chat, or send it through your own Resend account.</p>
      <div className="actions">{body.trim() && <Copy text={`${body.trim()}\n${url}`} label="Copy for the group chat" />}</div><OwnKeyToggle token={token} hostEmail={hostEmail} /></div>}
    {!canSend && notice.level !== 'over' && <Confirm token={token} hostEmail={hostEmail} />}
    {own && <p className="fine">Sending from {own} with your Resend key. <Act run={() => dropKey(token)} label="Remove the key" /></p>}
  </>;
}

function Confirm({ token, hostEmail }: { token: string; hostEmail: string | null }) {
  const [state, submit, pending] = useActionState(emailLink.bind(null, token), {} as State);
  return <form action={submit} className="over"><p><strong>Before you can email guests, confirm your own address.</strong> We’ll send your host link there. Open it and you’re set.</p>
    <label className="field"><span>Your email</span><input type="email" name="email" required defaultValue={hostEmail ?? ''} autoComplete="email" /></label>
    {state.error && <p role="alert" className="error">{state.error}</p>}{state.ok && <p role="status" className="good">{state.ok}</p>}
    <button className="button" disabled={pending}>{pending ? 'Sending' : 'Send my host link'}</button></form>;
}

function OwnKeyToggle({ token, hostEmail }: { token: string; hostEmail: string | null }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [state, submit, pending] = useActionState(ownKey.bind(null, token), {} as State);
  return <>
    <button type="button" className="link" onClick={() => dialog.current?.showModal()}>Use your own Resend key</button>
    <dialog ref={dialog} aria-labelledby="own-h">
      <h2 id="own-h" className="h2">Use your own Resend key</h2>
      <p>You need a <a href="https://resend.com" target="_blank" rel="noreferrer">Resend</a> account with a verified domain. A key with sending access only is enough. We store it encrypted, use it for this invite only, and send one test email now.</p>
      {/* Not a nested form: a dialog inside the composer's markup submits through its own button. */}
      <OwnKeyFields submit={submit} pending={pending} state={state} hostEmail={hostEmail} close={() => dialog.current?.close()} />
    </dialog>
  </>;
}
function OwnKeyFields({ submit, pending, state, hostEmail, close }: { submit: (f: FormData) => void; pending: boolean; state: State; hostEmail: string | null; close: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [, start] = useTransition();
  return <div ref={box}>
    <label className="field"><span>API key</span><input data-k="key" type="password" autoComplete="off" placeholder="re_" /></label>
    <label className="field"><span>Send from</span><input data-k="from" type="email" placeholder="you@yourdomain.com" /></label>
    <label className="field"><span>Send the test to</span><input data-k="test_to" type="email" defaultValue={hostEmail ?? ''} /></label>
    {state.error && <p role="alert" className="error">{state.error}</p>}{state.ok && <p role="status" className="good">{state.ok}</p>}
    <div className="actions"><button type="button" className="button" disabled={pending} onClick={() => {
      const f = new FormData();
      box.current!.querySelectorAll<HTMLInputElement>('input[data-k]').forEach((i) => f.set(i.dataset.k!, i.value));
      start(() => submit(f));
    }}>{pending ? 'Testing' : 'Test and save'}</button><button type="button" className="button quiet" onClick={close}>Close</button></div>
  </div>;
}

/** A small action; with `confirm`, the first press asks and the second does it. */
export function Act({ run, label, confirm }: { run: () => Promise<State>; label: string; confirm?: string }) {
  const [armed, setArmed] = useState(false);
  const [error, setError] = useState('');
  const [pending, start] = useTransition();
  return <><button type="button" className="link" disabled={pending} onBlur={() => setArmed(false)} onClick={() => {
    if (confirm && !armed) return setArmed(true);
    setArmed(false); setError('');
    start(async () => { const r = await run(); if (r?.error) setError(r.error); });
  }}>{armed ? confirm : label}</button>{error && <span role="alert" className="error"> {error}</span>}</>;
}
export const RemoveGuest = ({ token, id, name }: { token: string; id: string; name: string }) => <Act run={() => dropGuest(token, id)} label="Remove" confirm={`Remove ${name}?`} />;
export const FinishUpdate = ({ token, id }: { token: string; id: string }) => <Act run={async () => {
  const r = await resume(token, id); const x = r.result as any;
  return x?.stopped ? { error: x.stopped === 'error' ? 'Resend stopped again. Try later.' : 'Not enough free emails left to finish.' } : r;
}} label="Finish sending" />;
export const Danger = ({ token, cancelled }: { token: string; cancelled: boolean }) => <div className="actions">
  <Act run={() => cancel(token, !cancelled)} label={cancelled ? 'Put it back on' : 'Call it off'} confirm={cancelled ? undefined : 'Really call it off?'} />
  <Act run={() => destroy(token)} label="Delete everything" confirm="Delete the invite and all replies for good?" /></div>;

export function Hosting() {
  const [list, setList] = useState<{ token: string; title: string }[]>([]);
  useEffect(() => { try { setList(JSON.parse(localStorage.getItem('come-over:hosting') ?? '[]')); } catch {} }, []);
  if (!list.length) return null;
  const forget = (token: string) => { const next = list.filter((x) => x.token !== token); setList(next); localStorage.setItem('come-over:hosting', JSON.stringify(next)); };
  return <section className="hosting"><h2 className="h2">Your invites on this device</h2><ul>{list.map((x) => <li key={x.token}><a href={`/m/${x.token}`}>{x.title}</a> <button type="button" className="link" onClick={() => forget(x.token)}>Forget</button></li>)}</ul></section>;
}
