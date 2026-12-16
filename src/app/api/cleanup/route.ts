import { timingSafeEqual } from 'node:crypto';
import { cleanUp } from '@/lib/core';
export async function GET(req: Request) {
  const want = Buffer.from(`Bearer ${process.env.CRON_SECRET ?? ''}`), got = Buffer.from(req.headers.get('authorization') ?? '');
  if (!process.env.CRON_SECRET || want.length !== got.length || !timingSafeEqual(want, got)) return new Response('Not found', { status: 404 });
  return Response.json({ deleted: await cleanUp() });
}
