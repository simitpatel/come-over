// When to tell a host about the email allowance. Pure, so the composer can run it as they type.
export type Scope = 'event' | 'day' | 'month' | 'off';
export interface Remaining { left: number; scope: Scope; eventUsed: number; eventCap: number }
export type Notice =
  | { level: 'none' }
  | { level: 'near'; leftAfter: number }
  | { level: 'over'; needed: number; left: number; scope: Scope };

/** Quiet until this update would cross a cap, or leave too little for another one like it. */
export function allowanceNotice(needed: number, r: Remaining): Notice {
  if (needed === 0) return { level: 'none' };
  if (needed > r.left) return { level: 'over', needed, left: r.left, scope: r.scope };
  const leftAfter = r.left - needed;
  if (leftAfter < needed || r.eventUsed + needed >= r.eventCap * 0.8) return { level: 'near', leftAfter };
  return { level: 'none' };
}
