import { guestsForHost, managed } from '@/lib/core';
import { guestsCsv } from '@/lib/csv';
export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  const e = await managed((await params).token).catch(() => null);
  if (!e) return new Response('Not found', { status: 404 });
  return new Response(`\ufeff${guestsCsv(await guestsForHost(e))}`, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="guests.csv"', 'Cache-Control': 'no-store' } });
}
