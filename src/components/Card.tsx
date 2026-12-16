import Image from 'next/image';
import type { CSSProperties, ReactNode } from 'react';
import { fitTitle, TEMPLATES, type TemplateId } from '@/lib/templates';

export const themeVars = (id: TemplateId) => {
  const t = TEMPLATES[id];
  return { '--page': t.page, '--ink': t.ink, '--accent': t.accent, '--on-accent': t.onAccent, '--scheme': ['supper', 'mirrorball', 'martini', 'midnight'].includes(id) ? 'dark' : 'light' } as CSSProperties;
};

interface Props {
  template: TemplateId; title: string; when: string; place: string;
  /** Replaces the title, for editing in place. */
  titleSlot?: ReactNode; as?: 'h1' | 'p'; priority?: boolean; sizes?: string;
}
export function Card({ template, title, when, place, titleSlot, as: Title = 'p', priority, sizes = '(max-width: 800px) 100vw, 560px' }: Props) {
  const t = TEMPLATES[template];
  return (
    <div className={`card card-${t.align} ${t.art ? '' : 'card-words'}`}
      style={{ '--type': t.type, background: t.page, '--size': `${fitTitle(title, t)}cqi`, '--lead': t.lead, '--face': `var(--f-${t.id})`, '--case': t.upper ? 'uppercase' : 'none' } as CSSProperties}>
      {t.art && <Image src={`/art/${t.id}.jpg`} alt="" fill sizes={sizes} priority={priority} />}
      <div className="card-type">
        {titleSlot ?? <Title className="card-title">{title}</Title>}
        <p className="card-facts"><span>{when}</span>{place && <span>{place}</span>}</p>
      </div>
    </div>
  );
}
