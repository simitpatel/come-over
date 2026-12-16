// RFC 8058: mail apps POST here when someone presses their built-in unsubscribe button.
import { unsubscribe } from '@/lib/core';
type Ctx = { params: Promise<{ token: string }> };
export async function POST(_: Request, { params }: Ctx) { await unsubscribe((await params).token, false); return new Response('OK'); }
export async function GET(req: Request, { params }: Ctx) { return Response.redirect(new URL(`/u/${(await params).token}`, req.url)); }
