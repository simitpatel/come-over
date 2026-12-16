'use client';
import { useActionState, useEffect, useState } from 'react';
import type { State } from '@/app/actions';
import Link from 'next/link';
import { Card, themeVars } from './Card';
import { TEMPLATE_IDS, TEMPLATES, type TemplateId } from '@/lib/templates';
import { dayLine, fromLocalInput, timeLine } from '@/lib/time';

export interface Draft { template: TemplateId; title: string; host_name: string; starts: string; ends: string; tz: string; place: string; details: string; show_guests: boolean }

const pad = (n: number) => String(n).padStart(2, '0');
function nextSaturday(): string {
  const d = new Date();
  d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7 || 7));
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T19:00`;
}

export function Editor({ draft, action, isNew, emailOn, back }: { draft: Draft; action: (s: State, f: FormData) => Promise<State>; isNew: boolean; emailOn: boolean; back: { href: string; label: string } }) {
  const [d, setD] = useState(draft);
  const [hasEnd, setHasEnd] = useState(!!draft.ends);
  const [zones, setZones] = useState<string[]>(draft.tz ? [draft.tz] : []);
  const [state, submit, pending] = useActionState(action, {});
  const set = (p: Partial<Draft>) => setD((x) => ({ ...x, ...p }));

  useEffect(() => {
    const here = Intl.DateTimeFormat().resolvedOptions().timeZone;
    setZones([...new Set([draft.tz || here, here, ...Intl.supportedValuesOf('timeZone')])]);
    setD((x) => ({ ...x, tz: x.tz || here, starts: x.starts || nextSaturday() }));
  }, [draft.tz]);

  const t = TEMPLATES[d.template];
  const at = d.tz ? fromLocalInput(d.starts, d.tz) : null;
  const when = at ? `${dayLine(at, d.tz)}, ${timeLine(at, null, d.tz).replace(/ \S+$/, '')}` : 'Pick a date';

  return (
    <form action={submit} className="themed split" style={themeVars(d.template)}>
      <Link href={back.href} className="mark corner">{back.label}</Link>
      <input type="hidden" name="template" value={d.template} />
      <div className="split-card">
        <Card template={d.template} title={d.title || t.sample.title} when={when} place={d.place} priority titleSlot={
          <textarea className="card-title" name="title" aria-label="Title" required maxLength={80} rows={1} autoFocus={isNew}
            placeholder={t.sample.title} value={d.title} onChange={(e) => set({ title: e.target.value.replace(/\n/g, ' ') })} />
        } />
        <fieldset className="swatches">
          <legend className="sr">Design</legend>
          {TEMPLATE_IDS.map((id) => (
            <label key={id} title={TEMPLATES[id].label}>
              <input type="radio" name="pick" checked={id === d.template} onChange={() => set({ template: id })} />
              <span style={{ background: TEMPLATES[id].art ? `url(/art/${id}-email.jpg) center/cover` : TEMPLATES[id].page }} />
              <span className="sr">{TEMPLATES[id].label}</span>
            </label>
          ))}
        </fieldset>
      </div>
      <div className="split-form">
        <h1 className="h">{isNew ? 'Make your invite' : 'Change the details'}</h1>
        <p className="lede">Type your title right on the card.</p>
        <label className="field"><span>Hosted by</span><input name="host_name" required maxLength={60} autoComplete="name" value={d.host_name} onChange={(e) => set({ host_name: e.target.value })} /></label>
        <div className="row">
          <label className="field"><span>Starts</span><input type="datetime-local" name="starts" required value={d.starts} onChange={(e) => set({ starts: e.target.value })} /></label>
          {hasEnd
            ? <label className="field"><span>Ends</span><input type="datetime-local" name="ends" min={d.starts} value={d.ends} onChange={(e) => set({ ends: e.target.value })} /></label>
            : <button type="button" className="link" onClick={() => { setHasEnd(true); set({ ends: d.starts }); }}>Add an end time</button>}
        </div>
        <label className="field"><span>Time zone</span>
          <select name="tz" value={d.tz} onChange={(e) => set({ tz: e.target.value })}>{zones.map((z) => <option key={z} value={z}>{z.replace(/_/g, ' ')}</option>)}</select></label>
        <label className="field"><span>Where</span><input name="place" maxLength={200} value={d.place} onChange={(e) => set({ place: e.target.value })} placeholder="Address, or “I’ll text you”" /></label>
        <label className="field"><span>Anything else</span><textarea name="details" rows={3} maxLength={2000} value={d.details} onChange={(e) => set({ details: e.target.value })} placeholder="What to bring, where to park, when to leave" /></label>
        <label className="check"><input type="checkbox" name="show_guests" checked={d.show_guests} onChange={(e) => set({ show_guests: e.target.checked })} /> Let guests see who’s coming</label>
        {isNew && emailOn && <label className="field"><span>Your email (optional)</span><input type="email" name="host_email" autoComplete="email" aria-describedby="why" /><small id="why">We’ll send you your host link. You also need it to email updates to guests.</small></label>}
        {state.error && <p role="alert" className="error">{state.error}</p>}
        <button className="button" disabled={pending}>{pending ? 'Saving' : isNew ? 'Make the invite' : 'Save changes'}</button>
      </div>
    </form>
  );
}
