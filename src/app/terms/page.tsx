import type { Metadata } from 'next';
import Link from 'next/link';
export const metadata: Metadata = { title: 'Terms: Come Over' };
export default function Terms() {
  return <main className="plain prose"><Link href="/" className="mark">Come Over</Link><h1 className="h">Terms</h1>
    <section><h2 className="h2">What this is</h2><p>Come Over is a free tool for making invites and collecting replies. Hosts write the invites and run the events. We don’t organize, check or endorse any of them, and we aren’t part of any arrangement between hosts and guests.</p></section>
    <section><h2 className="h2">What you agree to</h2><ul>
      <li>You’re responsible for what you post and for the events you host.</li>
      <li>Don’t use Come Over for anything illegal, for scams, harassment or spam, to pretend to be someone else, or to share private details without permission.</li>
      <li>Only email guests about the event they replied to.</li>
      <li>Keep your host link private. Anyone who has it controls the invite, and we can’t recover it.</li></ul></section>
    <section><h2 className="h2">What we can do</h2><p>We can remove any invite, limit use, or shut the service down at any time. To flag an invite, use the “Report this invite” link at the bottom of it.</p></section>
    <section><h2 className="h2">No guarantees</h2><p>Come Over is provided as is, without warranties of any kind. As far as the law allows, we aren’t liable for losses that come from using it, from an event, or from lost or deleted data. Keep your own copy of anything important.</p></section>
  </main>;
}
