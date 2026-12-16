import type { Metadata } from 'next';
import Link from 'next/link';
import { Card } from '@/components/Card';
import { Composer, Danger, FinishUpdate, Remember, RemoveGuest, Share } from '@/components/Host';
import { guestsOf, managed, recipients, UserError } from '@/lib/core';
import { db } from '@/lib/db';
import { allowance, appUrl } from '@/lib/mail';
import { dayLine, timeLine } from '@/lib/time';

export const metadata: Metadata = { title: 'Your host page', robots: { index: false } };
type Props = { params: Promise<{ token: string }>; searchParams: Promise<{ new?: string; v?: string }> };

export default async function Host({ params, searchParams }: Props) {
  const { token } = await params, q = await searchParams;
  let e;
  try { e = await managed(token); } catch (x) {
    if (!(x instanceof UserError)) throw x;
    return <main className="plain"><h1 className="h">This host link doesn’t work</h1><p>Check that you copied all of it, or the invite may have been deleted.</p><p><Link href="/">Back to Come Over</Link></p></main>;
  }
  const [guests, coming, all, left, blasts] = await Promise.all([
    guestsOf(e.id), recipients(e.id, 'coming'), recipients(e.id, 'all'), allowance(e),
    (await db()).query('select id, body, sent_count, jsonb_array_length(recipients) as total, created_at from blasts where event_id = $1 order by created_at desc', [e.id]).then((r) => r.rows),
  ]);
  const url = `${appUrl()}/e/${e.id}`, day = dayLine(e.starts_at, e.tz), time = timeLine(e.starts_at, e.ends_at, e.tz);
  const heads = (s: string) => guests.filter((g) => g.status === s).reduce((n, g) => n + 1 + g.plus_ones, 0);
  return (
    <main className="host">
      <Remember token={token} title={e.title} sig={q.v} />
      <Link href="/" className="mark">Come Over</Link>
      <div className="host-grid">
        <aside><a href={`/e/${e.id}`}><Card template={e.template} title={e.title} when={`${day}, ${time.replace(/ \S+$/, '')}`} place="" sizes="320px" priority /></a>
          <p><Link href={`/m/${token}/edit`}>Change the design or details</Link></p></aside>
        <div>
          <h1 className="h">{q.new ? 'Your invite is ready' : e.title}</h1>
          {e.cancelled_at && <p className="error">You called this off. Guests see that on the invite, but haven’t been told any other way.</p>}
          {q.new && <p className="lede">Send guests the link below. The page you’re on now is your private host page. {q.new === 'emailed' ? 'We emailed you the link to it.' : 'Bookmark it, because it’s the only way back.'}</p>}
          <section><h2 className="h2">Invite link</h2><Share url={url} message={`${e.title}: ${day}, ${time}. Are you in? ${url}`} /></section>
          <section><h2 className="h2">Replies</h2>
            <p className="tally"><span><b>{heads('yes')}</b> going</span><span><b>{heads('maybe')}</b> maybe</span><span><b>{heads('no')}</b> can’t go</span></p>
            {guests.length === 0 ? <p>No replies yet.</p> : <>
              <table><thead><tr><th>Name</th><th>Reply</th><th>Note</th><th><span className="sr">Remove</span></th></tr></thead><tbody>
                {guests.map((g) => <tr key={g.id}><td>{g.name}{g.plus_ones ? ` +${g.plus_ones}` : ''}{g.email && <small>{g.email}</small>}</td><td>{{ yes: 'Going', maybe: 'Maybe', no: 'Can’t go' }[g.status as 'yes']}</td><td>{g.note}</td><td><RemoveGuest token={token} id={g.id} name={g.name} /></td></tr>)}
              </tbody></table><p><a href={`/m/${token}/csv`}>Download as a spreadsheet</a></p></>}
          </section>
          <section><h2 className="h2">Send an update</h2>
            <Composer token={token} host={e.host_name} url={url} counts={{ coming: coming.length, all: all.length }} left={left} canSend={!!e.own_key_enc || !!e.host_verified_at || left.scope === 'off'} own={e.own_from} hostEmail={e.host_email} />
            {blasts.length > 0 && <ul className="sent">{blasts.map((b) => <li key={b.id}><p>{b.body}</p><small>{dayLine(b.created_at, e.tz)}. {b.sent_count < b.total ? <>Sent to {b.sent_count} of {b.total}. <FinishUpdate token={token} id={b.id} /></> : `Sent to ${b.total}.`}</small></li>)}</ul>}
          </section>
          <section><h2 className="h2">Change of plans</h2><Danger token={token} cancelled={!!e.cancelled_at} /></section>
        </div>
      </div>
    </main>
  );
}
