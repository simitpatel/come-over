import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { update } from '@/app/actions';
import { Editor } from '@/components/Editor';
import { managed } from '@/lib/core';
import { toLocalInput } from '@/lib/time';
export const metadata: Metadata = { title: 'Change your invite', robots: { index: false } };
export default async function Edit({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const e = await managed(token).catch(() => notFound());
  return <main><Editor back={{ href: `/m/${token}`, label: 'Back' }} isNew={false} emailOn={false} action={update.bind(null, token)} draft={{
    template: e.template, title: e.title, host_name: e.host_name, tz: e.tz, starts: toLocalInput(e.starts_at, e.tz), ends: e.ends_at ? toLocalInput(e.ends_at, e.tz) : '', place: e.place, details: e.details, show_guests: e.show_guests }} /></main>;
}
