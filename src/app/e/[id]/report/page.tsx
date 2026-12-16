import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ReportForm } from '@/components/Report';
import { getEvent, reportsOn } from '@/lib/core';
export const metadata: Metadata = { title: 'Report an invite', robots: { index: false } };
export default async function Report({ params }: { params: Promise<{ id: string }> }) {
  const e = await getEvent((await params).id);
  if (!e || !reportsOn()) notFound();
  return <main className="plain"><h1 className="h">Report “{e.title}”</h1><ReportForm invite={e.invite} /></main>;
}
