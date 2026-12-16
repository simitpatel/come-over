import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { Card, themeVars } from '@/components/Card';
import { Reply } from '@/components/Reply';
import { emailIsOn, getEvent, guestByLink, guestsOf, reportsOn } from '@/lib/core';
import { appUrl } from '@/lib/mail';
import type { TemplateId } from '@/lib/templates';
import { dayLine, googleCalendarUrl, timeLine } from '@/lib/time';

const load = cache(getEvent);
type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ r?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const e = await load((await params).id);
  if (!e) return {};
  const description = `${e.host_name} invited you. ${dayLine(e.starts_at, e.tz)}, ${timeLine(e.starts_at, e.ends_at, e.tz)}.`;
  return { title: e.title, description, robots: { index: false }, openGraph: { title: e.title, description, url: `/e/${e.invite}` }, twitter: { card: 'summary_large_image' } };
}

export default async function Invite({ params, searchParams }: Props) {
  const e = await load((await params).id);
  if (!e) notFound();
  const { r } = await searchParams;
  const g = r ? await guestByLink(e, r) : null;
  const mine = g ? { token: r!, guest: { name: g.name, status: g.status, plus_ones: g.plus_ones, email: g.email ?? '', note: g.note } } : null;
  const guests = e.show_guests ? (await guestsOf(e)).filter((x) => x.status !== 'no') : [];
  const day = dayLine(e.starts_at, e.tz), time = timeLine(e.starts_at, e.ends_at, e.tz);
  const names = (status: string) => guests.filter((x) => x.status === status).map((x) => x.name + (x.plus_ones ? ` +${x.plus_ones}` : ''));
  const head = (status: string) => guests.filter((x) => x.status === status).reduce((n, x) => n + 1 + x.plus_ones, 0);
  const over = new Date(e.ends_at ?? new Date(e.starts_at).getTime() + 12 * 3600_000) < new Date();

  return (
    <main className="themed split" style={themeVars(e.template as TemplateId)}>
      <div className="split-card"><Card as="h1" template={e.template} title={e.title} when={`${day}, ${time.replace(/ \S+$/, '')}`} place="" priority /></div>
      <div className="split-form">
        {e.cancelled_at && <p className="banner">{e.host_name} called this one off.</p>}
        <p className="hosted">{e.host_name} is inviting you</p>
        <dl className="facts">
          <div><dt>When</dt><dd>{day}<br />{time}</dd></div>
          {e.place && <div><dt>Where</dt><dd><a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(e.place)}`} target="_blank" rel="noreferrer">{e.place}</a></dd></div>}
        </dl>
        {e.details && <p className="details">{e.details}</p>}
        {over && !e.cancelled_at ? <p className="said">This one’s over.</p> : !e.cancelled_at && <Reply eventId={e.invite} host={e.host_name} emailOn={emailIsOn()} initial={mine} />}
        {guests.length > 0 && <section className="who">
          {(['yes', 'maybe'] as const).map((s) => names(s).length > 0 && <div key={s}><h2>{s === 'yes' ? 'Going' : 'Maybe'} ({head(s)})</h2><p>{names(s).join(', ')}</p></div>)}
        </section>}
        {!e.cancelled_at && !over && <p className="calendar">Add to <a href={`/e/${e.invite}/ics`}>Apple or Outlook calendar</a> or <a href={googleCalendarUrl(e as any, `${appUrl()}/e/${e.invite}`)} target="_blank" rel="noreferrer">Google Calendar</a></p>}
        <p className="fine foot"><Link href="/">Made with Come Over</Link> <Link href="/privacy">Privacy</Link> {reportsOn() && <Link href={`/e/${e.invite}/report`} prefetch={false}>Report this invite</Link>}</p>
      </div>
    </main>
  );
}
