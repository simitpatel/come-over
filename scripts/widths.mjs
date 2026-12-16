// Reads glyph widths out of the template fonts so titles can be fitted without a browser.
// Re-run after changing a font: node scripts/widths.mjs
import { readFileSync, writeFileSync } from 'node:fs';
const out = {};
for (const id of ['supper', 'mirrorball', 'cake', 'picnic', 'martini', 'house', 'midnight', 'plain']) {
  const b = readFileSync(new URL(`../fonts/${id}.ttf`, import.meta.url));
  const tables = {};
  for (let i = 0; i < b.readUInt16BE(4); i++) tables[b.toString('latin1', 12 + i * 16, 16 + i * 16)] = b.readUInt32BE(20 + i * 16);
  const em = b.readUInt16BE(tables.head + 18), nH = b.readUInt16BE(tables.hhea + 34);
  const adv = (g) => b.readUInt16BE(tables.hmtx + Math.min(g, nH - 1) * 4) / em;
  let sub;
  for (let i = 0; i < b.readUInt16BE(tables.cmap + 2); i++) {
    const at = tables.cmap + b.readUInt32BE(tables.cmap + 8 + i * 8);
    if (b.readUInt16BE(at) === 4) sub = at;
  }
  const n = b.readUInt16BE(sub + 6) / 2, u = (o) => b.readUInt16BE(sub + o);
  const glyph = (c) => {
    for (let i = 0; i < n; i++) {
      if (c > u(14 + i * 2)) continue;
      const start = u(16 + n * 2 + i * 2), delta = u(16 + n * 4 + i * 2), ro = u(16 + n * 6 + i * 2);
      if (c < start) return 0;
      if (!ro) return (c + delta) & 0xffff;
      const g = u(16 + n * 6 + i * 2 + ro + (c - start) * 2);
      return g && (g + delta) & 0xffff;
    }
    return 0;
  };
  const w = {};
  for (const c of [...Array(0x17f - 0x1f).keys()].map((i) => i + 0x20).concat(0x2013, 0x2014, 0x2018, 0x2019, 0x201c, 0x201d, 0x2026)) {
    const g = glyph(c);
    if (g) w[String.fromCharCode(c)] = Math.round(adv(g) * 1000);
  }
  out[id] = w;
  console.log(id, Object.keys(w).length, 'glyphs');
}
writeFileSync(new URL('../src/lib/widths.json', import.meta.url), JSON.stringify(out));
