import type { Metadata } from 'next';
import Link from 'next/link';
export const metadata: Metadata = { title: 'Privacy: Come Over' };
export default function Privacy() {
  return <main className="plain prose"><Link href="/" className="mark">Come Over</Link><h1 className="h">Privacy</h1>
    <section><h2 className="h2">What we keep</h2><p>What hosts and guests type: the invite, names, replies, and any notes or email addresses. We don’t ask for accounts or phone numbers, and we don’t use ads or tracking.</p></section>
    <section><h2 className="h2">Who can read it</h2>
      <p>Everything you type is encrypted in our database, and the key is in the link. Anyone with the invite link can see the invite and, if the host allows it, who’s coming. Only the host link opens guests’ notes and email addresses.</p>
      <p>We can’t open an invite from the database alone. We can still see how many people replied and what they chose, when, and the day the invite will be deleted.</p></section>
    <section><h2 className="h2">Where that stops</h2><p>This isn’t end-to-end encryption. Our server unlocks an invite while someone is using its link.</p>
      <ul><li>Emails go through Resend, which keeps a copy for about 30 days. We can see those copies, including addresses, messages and the private links inside them.</li>
        <li>Our host, Vercel, keeps request logs for a short time. They can include links and IP addresses.</li>
        <li>A host can send updates through their own Resend account. Those copies are in their account, not ours.</li>
        <li>If someone reports an invite, we get its link and can open it.</li></ul></section>
    <section><h2 className="h2">When it’s deleted</h2><p>Invites and replies are deleted about 30 days after the event. Hosts can delete everything sooner from their host page. Database backups may last a little longer.</p>
      <p>To limit abuse we count requests using a scrambled form of your IP address. If you stop all email from us, we keep a scrambled form of your address so we can honor that.</p></section>
    <section><h2 className="h2">Check for yourself</h2><p>The code is <a href="https://github.com/simitpatel/come-over">open source</a>.</p></section>
  </main>;
}
