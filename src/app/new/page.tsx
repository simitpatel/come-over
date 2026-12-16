import type { Metadata } from 'next';
import { create } from '../actions';
import { Editor } from '@/components/Editor';
import { isTemplate } from '@/lib/templates';

export const metadata: Metadata = { title: 'Make an invite' };
export default async function New({ searchParams }: { searchParams: Promise<{ t?: string }> }) {
  const { t } = await searchParams;
  return <main><Editor back={{ href: '/', label: 'Come Over' }} isNew action={create} emailOn={!!(process.env.RESEND_API_KEY && process.env.RESEND_FROM)}
      draft={{ template: isTemplate(t) ? t : 'supper', title: '', host_name: '', starts: '', ends: '', tz: '', place: '', details: '', show_guests: true }} /></main>;
}
