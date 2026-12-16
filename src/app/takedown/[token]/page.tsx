import type { Metadata } from 'next';
import { TakeDown } from '@/components/Report';
export const metadata: Metadata = { title: 'Take down an invite', robots: { index: false } };
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  return <main className="plain"><h1 className="h">Take down this invite?</h1><TakeDown token={(await params).token} /></main>;
}
