import { expect, it } from 'vitest';
import { guestsCsv } from '@/lib/csv';
it('quotes cells and defuses spreadsheet formulas', () => {
  const out = guestsCsv([{ name: '=HYPERLINK("x")', status: 'yes', plus_ones: 1, email: null, note: 'a, "b"' }]);
  expect(out.split('\r\n')[1]).toBe(`"'=HYPERLINK(""x"")","Going","1","","a, ""b"""`);
});
