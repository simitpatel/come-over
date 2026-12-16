import { expect, it } from 'vitest';
import { fromLocalInput, ics, timeLine, toLocalInput } from '@/lib/time';
import { fitTitle, measure, TEMPLATES } from '@/lib/templates';

it('converts wall-clock time through the zone, including DST', () => {
  expect(fromLocalInput('2027-01-10T18:00', 'America/New_York')!.toISOString()).toBe('2027-01-10T23:00:00.000Z');
  expect(fromLocalInput('2027-07-10T18:00', 'America/New_York')!.toISOString()).toBe('2027-07-10T22:00:00.000Z');
  expect(fromLocalInput('2027-03-14T03:00', 'America/New_York')!.toISOString()).toBe('2027-03-14T07:00:00.000Z');
  expect(fromLocalInput('2027-01-10T18:00', 'Asia/Kolkata')!.toISOString()).toBe('2027-01-10T12:30:00.000Z');
  expect(toLocalInput('2027-01-10T23:00:00Z', 'America/New_York')).toBe('2027-01-10T18:00');
  expect(fromLocalInput('nope', 'America/New_York')).toBeNull();
  expect(fromLocalInput('2027-01-10T18:00', 'Mars/Base')).toBeNull();
});
it('writes times the way people do', () => {
  expect(timeLine('2027-01-10T23:00:00Z', null, 'America/New_York')).toBe('6 PM EST');
  expect(timeLine('2027-01-10T23:30:00Z', '2027-01-11T03:00:00Z', 'America/New_York')).toBe('6:30 PM to 10 PM EST');
});
it('makes a valid calendar file', () => {
  const f = ics({ id: 'a', title: 'Eat, drink; nap', starts_at: '2027-01-10T23:00:00Z', ends_at: null, place: 'Home', details: 'é'.repeat(100) }, 'https://x.test/e/a');
  expect(f).toContain('SUMMARY:Eat\\, drink\\; nap');
  expect(f).toContain('DTEND:20270111T020000Z');
  for (const l of f.split('\r\n')) expect(Buffer.byteLength(l)).toBeLessThanOrEqual(75);
});
it('shrinks long titles to fit every template', () => {
  for (const t of Object.values(TEMPLATES)) {
    expect(fitTitle('Hi', t)).toBe(t.max);
    expect(fitTitle('A really long title that goes on and on until the very last letter', t)).toBeLessThan(t.max);
  }
});
it('never sizes a title so that a word has to break', () => {
  for (const t of Object.values(TEMPLATES)) for (const w of ['Housewarming!', 'WWWWWWWWWWWWWWW', 'Congratulations', 'パーティー'])
    expect(measure(w, t) * fitTitle(w, t)).toBeLessThanOrEqual(84);
});
