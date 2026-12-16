import Link from 'next/link';
import { Card } from '@/components/Card';
import { Hosting } from '@/components/Host';
import { TEMPLATE_IDS, TEMPLATES } from '@/lib/templates';

export default function Home() {
  return (
    <main className="home">
      <header><Link href="/" className="mark">Come Over</Link><Link href="/new" className="button">Make an invite</Link></header>
      <section className="pitch">
        <h1>Pick an invite. Send the link.</h1>
        <p>Guests reply with their name. They don’t need an app, an account or a phone number, and neither do you.</p>
      </section>
      <ul className="wall">
        {TEMPLATE_IDS.map((id, i) => { const t = TEMPLATES[id]; return (
          <li key={id}><Link href={`/new?t=${id}`} aria-label={`Start with ${t.label}`}><Card template={id} {...t.sample} priority={i < 4} sizes="(max-width: 700px) 75vw, 25vw" /></Link></li>
        ); })}
      </ul>
      <Hosting />
      <section className="notes">
        <div><h2 className="h2">For your guests</h2><p>One page with the plan and three buttons: going, maybe, can’t go. They can change their mind later, add a plus-one, or put it in their calendar.</p></div>
        <div><h2 className="h2">For you</h2><p>A private host link with the headcount and every note. Guests who leave an email get your updates. For everyone else, copy the same message into the group chat.</p></div>
      </section>
      <footer className="fine">Made by <a href="https://twitter.com/simitpatel" target="_blank" rel="noreferrer">@simitpatel</a></footer>
    </main>
  );
}
