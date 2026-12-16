// The link preview is the invite, for most guests the first thing they see, in a group chat.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';
import { getEvent } from '@/lib/core';
import { fitTitle, TEMPLATES, type TemplateId } from '@/lib/templates';
import { dayLine, timeLine } from '@/lib/time';

export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export const alt = 'Invitation';

export default async function Og({ params }: { params: Promise<{ id: string }> }) {
  const e = await getEvent((await params).id);
  if (!e) return new Response('Not found', { status: 404 });
  const t = TEMPLATES[e.template as TemplateId];
  const root = process.cwd();
  const [face, ui, art] = await Promise.all([
    readFile(join(root, 'fonts', `${t.id}.ttf`)), readFile(join(root, 'fonts', 'ui-600.ttf')),
    t.art ? readFile(join(root, 'public/art', `${t.id}.jpg`)) : null,
  ]);
  // Words on the left over the page colour, the art's subject on the right.
  const wide = t.art ? 590 : 1080;
  const fs = (fitTitle(e.title, { ...t, room: t.art ? 0.6 : 0.36, max: t.art ? 21 : 15 }) / 100) * wide;
  return new ImageResponse(
    <div style={{ width: '100%', height: '100%', display: 'flex', background: t.page, color: t.ink }}>
      <div style={{ width: t.art ? 696 : 1200, height: 630, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: '56px 50px 56px 56px' }}>
        <div style={{ display: 'flex', fontFamily: 'face', fontSize: fs, lineHeight: Math.max(1, t.lead), textTransform: t.upper ? 'uppercase' : 'none' }}>{e.title}</div>
        <div style={{ display: 'flex', flexDirection: 'column', fontFamily: 'ui', fontSize: 32, lineHeight: 1.35 }}>
          <span>{`${dayLine(e.starts_at, e.tz)}, ${timeLine(e.starts_at, null, e.tz).replace(/ \S+$/, '')}`}</span>
          <span>{e.cancelled_at ? 'Called off' : `${e.host_name} is inviting you`}</span>
        </div>
      </div>
      {art && <img src={`data:image/jpeg;base64,${art.toString('base64')}`} width={504} height={630} alt="" style={{ objectFit: 'cover' }} />}
    </div>,
    { ...size, fonts: [{ name: 'face', data: face }, { name: 'ui', data: ui }] });
}
