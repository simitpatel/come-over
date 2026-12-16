import type { Metadata } from 'next';
import { Stop } from '@/components/Stop';
import { getEvent, guestByToken } from '@/lib/core';
export const metadata: Metadata = { title: 'Stop emails', robots: { index: false } };
export default async function Unsubscribe({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const g = await guestByToken(token, 'unsub'), e = g && (await getEvent(g.event_id));
  return <main className="plain"><h1 className="h">{e ? 'Stop these emails?' : 'Nothing to stop'}</h1>{e ? <Stop token={token} title={e.title} /> : <p>This invite was deleted, so it won’t email you again.</p>}</main>;
}
