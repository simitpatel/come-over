import type { Metadata } from 'next';
import { Stop } from '@/components/Stop';
import { canUnsubscribe } from '@/lib/core';
export const metadata: Metadata = { title: 'Stop emails', robots: { index: false } };
export default async function Unsubscribe({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params, ok = canUnsubscribe(token);
  return <main className="plain"><h1 className="h">{ok ? 'Stop these emails?' : 'This link doesn’t work'}</h1>{ok ? <Stop token={token} /> : <p>Check that you copied all of it.</p>}</main>;
}
