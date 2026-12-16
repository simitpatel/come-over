import widths from './widths.json';

// Each template is a set of art-direction choices, not a colour swap: art, type, and where the words sit.
export type TemplateId = 'supper' | 'mirrorball' | 'cake' | 'picnic' | 'martini' | 'house' | 'midnight' | 'plain';
export interface Template {
  id: TemplateId; label: string; art: boolean;
  /** Around the card, on the invite page. */
  page: string; ink: string; accent: string; onAccent: string;
  /** Words on the card. */
  type: string; align: 'left' | 'center'; upper?: boolean; lead: number;
  /** Share of card height the title may fill, and the most it may grow (% of card width). */
  room: number; max: number;
  sample: { title: string; when: string; place: string };
}
const T = (t: Template) => t;
export const TEMPLATES: Record<TemplateId, Template> = {
  supper: T({ id: 'supper', label: 'Supper', art: true, page: '#a3241a', ink: '#fff0d9', accent: '#f6cf5f', onAccent: '#4a100b', type: '#fff0d9', align: 'center', lead: 1.02, room: 0.23, max: 14.5, sample: { title: 'Sunday red sauce', when: 'Sunday, 6 PM', place: 'Nina’s kitchen' } }),
  mirrorball: T({ id: 'mirrorball', label: 'Mirrorball', art: true, page: '#0a0a10', ink: '#f1f0fb', accent: '#8b95ff', onAccent: '#0a0a20', type: '#f1f0fb', align: 'left', upper: true, lead: 0.94, room: 0.42, max: 27, sample: { title: 'Last one out, lights off', when: 'Friday, 10 PM', place: 'The basement' } }),
  cake: T({ id: 'cake', label: 'Cake', art: true, page: '#ffd3e0', ink: '#22308c', accent: '#22308c', onAccent: '#fff3f7', type: '#22308c', align: 'center', lead: 1, room: 0.15, max: 10, sample: { title: 'Theo turns thirty', when: 'Saturday, 8 PM', place: 'Bar Lune' } }),
  picnic: T({ id: 'picnic', label: 'Picnic', art: true, page: '#c3e2ec', ink: '#1d4329', accent: '#1d4329', onAccent: '#f2fafc', type: '#1d4329', align: 'center', lead: 1.02, room: 0.3, max: 16, sample: { title: 'Lunch on the long grass', when: 'Saturday, noon', place: 'North Meadow' } }),
  martini: T({ id: 'martini', label: 'Martini', art: true, page: '#14301f', ink: '#f2efdc', accent: '#d3d977', onAccent: '#17301f', type: '#f2efdc', align: 'left', lead: 1, room: 0.33, max: 18, sample: { title: 'One drink, maybe three', when: 'Thursday, 7 PM', place: 'Ana and Jo’s' } }),
  house: T({ id: 'house', label: 'New place', art: true, page: '#a5acdf', ink: '#231a3d', accent: '#231a3d', onAccent: '#ffe9d6', type: '#231a3d', align: 'left', lead: 0.96, room: 0.26, max: 17, sample: { title: 'We have keys and no chairs', when: 'Sunday, 3 PM', place: '14 Alder Street' } }),
  midnight: T({ id: 'midnight', label: 'Midnight', art: true, page: '#060d19', ink: '#f6e3bb', accent: '#e5b15c', onAccent: '#1a1204', type: '#f6e3bb', align: 'center', lead: 1.04, room: 0.32, max: 18, sample: { title: 'See the year out', when: 'December 31, 9 PM', place: 'The roof' } }),
  plain: T({ id: 'plain', label: 'Just words', art: false, page: '#ffc91f', ink: '#16130a', accent: '#16130a', onAccent: '#ffc91f', type: '#16130a', align: 'left', lead: 0.94, room: 0.72, max: 27, sample: { title: 'Come as you are, bring ice', when: 'Tonight, 8 PM', place: 'Ours' } }),
};
export const TEMPLATE_IDS = Object.keys(TEMPLATES) as TemplateId[];
export const isTemplate = (x: unknown): x is TemplateId => typeof x === 'string' && x in TEMPLATES;

/** Width of a string in ems, from the template's own font. Characters it lacks count as a full em. */
export function measure(s: string, t: Template): number {
  const w = widths[t.id] as Record<string, number>;
  let n = 0;
  for (const c of t.upper ? s.toUpperCase() : s) n += w[c] ?? 1000;
  return n / 1000;
}

/** Largest title size, in % of card width, that wraps into the template's space without breaking a word. */
export function fitTitle(title: string, t: Template): number {
  const words = (title.trim() || 'Untitled').split(/\s+/).map((w) => measure(w, t));
  const space = measure(' ', t), W = 84, H = 125 * t.room;
  for (let s = t.max; s > 2; s -= 0.25) {
    let lines = 1, cur = 0;
    for (const w of words) {
      const next = cur ? cur + space + w : w;
      if (cur && next * s > W) { lines++; cur = w; } else cur = next;
    }
    if (words.every((w) => w * s <= W) && lines * s * t.lead <= H) return s;
  }
  return 2;
}
