import type { Row } from './db';
// A leading = + - @ would run as a formula when the host opens the file, so quote it as text.
const cell = (v: unknown) => { const s = String(v ?? ''); return `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`; };
export const guestsCsv = (guests: Row[]) =>
  [['Name', 'Reply', 'Plus ones', 'Email', 'Note'], ...guests.map((g) => [g.name, { yes: 'Going', maybe: 'Maybe', no: 'Can’t go' }[g.status as 'yes'], g.plus_ones, g.email, g.note])]
    .map((r) => r.map(cell).join(',')).join('\r\n');
