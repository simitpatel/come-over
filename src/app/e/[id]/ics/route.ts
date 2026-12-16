import { getEvent } from '@/lib/core';
import { appUrl } from '@/lib/mail';
import { ics } from '@/lib/time';
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const e = await getEvent((await params).id);
  if (!e) return new Response('Not found', { status: 404 });
  return new Response(ics(e as any, `${appUrl()}/e/${e.invite}`), { headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': 'attachment; filename="invite.ics"' } });
}
