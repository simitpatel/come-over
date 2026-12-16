// Hosts type a wall-clock time in their own zone; we store the instant plus the zone.
export function validZone(tz: string): boolean {
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch { return false; }
}

function wallClock(at: Date, tz: string): string {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).formatToParts(at).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}
export const toLocalInput = (at: Date | string, tz: string) => wallClock(new Date(at), tz);

/** '2026-12-31T20:00' in tz → instant. Null if malformed. Times skipped by DST move forward an hour. */
export function fromLocalInput(local: string, tz: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local) || !validZone(tz)) return null;
  const want = Date.parse(`${local}:00Z`);
  if (Number.isNaN(want)) return null;
  const offset = (t: number) => Date.parse(`${wallClock(new Date(t), tz)}:00Z`) - t;
  let t = want - offset(want);
  t = want - offset(t);
  return new Date(t);
}

const fmt = (o: Intl.DateTimeFormatOptions, tz: string) => new Intl.DateTimeFormat('en-US', { timeZone: tz, ...o });
export const dayLine = (at: Date | string, tz: string) =>
  fmt({ weekday: 'long', month: 'long', day: 'numeric' }, tz).format(new Date(at));
export function timeLine(start: Date | string, end: Date | string | null, tz: string): string {
  const t = fmt({ hour: 'numeric', minute: '2-digit' }, tz);
  const clean = (d: Date | string) => t.format(new Date(d)).replace(':00', '');
  const zone = fmt({ hour: 'numeric', timeZoneName: 'short' }, tz).formatToParts(new Date(start)).find((p) => p.type === 'timeZoneName')?.value ?? '';
  return `${end ? `${clean(start)} to ${clean(end)}` : clean(start)} ${zone}`.trim();
}

const stamp = (d: Date | string) => new Date(d).toISOString().replace(/[-:]|\.\d{3}/g, '');
interface Cal { id: string; title: string; starts_at: Date | string; ends_at: Date | string | null; place: string; details: string; cancelled_at?: unknown }
const endOf = (e: Cal) => e.ends_at ?? new Date(new Date(e.starts_at).getTime() + 3 * 3600_000);

export function googleCalendarUrl(e: Cal, url: string): string {
  const q = new URLSearchParams({ action: 'TEMPLATE', text: e.title, dates: `${stamp(e.starts_at)}/${stamp(endOf(e))}`, location: e.place, details: `${e.details}\n\n${url}`.trim() });
  return `https://calendar.google.com/calendar/render?${q}`;
}
export function ics(e: Cal, url: string): string {
  const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');
  // RFC 5545: lines of at most 75 octets, continued with a leading space.
  const fold = (line: string) => {
    const out: string[] = []; let cur = '', size = 0;
    for (const ch of line) {
      const b = Buffer.byteLength(ch);
      if (size + b > 74) { out.push(cur); cur = ' '; size = 1; }
      cur += ch; size += b;
    }
    return [...out, cur].join('\r\n');
  };
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Come Over//EN', 'BEGIN:VEVENT',
    `UID:${e.id}@come-over`, `DTSTAMP:${stamp(new Date())}`, `DTSTART:${stamp(e.starts_at)}`, `DTEND:${stamp(endOf(e))}`,
    `SUMMARY:${esc(e.title)}`, `LOCATION:${esc(e.place)}`, `DESCRIPTION:${esc(`${e.details}\n\n${url}`.trim())}`, `URL:${url}`,
    `STATUS:${e.cancelled_at ? 'CANCELLED' : 'CONFIRMED'}`, 'END:VEVENT', 'END:VCALENDAR', '',
  ].map(fold).join('\r\n');
}
