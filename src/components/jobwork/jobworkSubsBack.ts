// What came back of an embroidery job's sub-components (owner, 18 Dec 2026:
// "Receive for job work > embroidery should also have receiving of
// sub-components … Should also show how many subcomponents units were given
// to make"). Each receipt keeps [{name, unit, qty}] (jobwork_entries.subs);
// a sub-component is matched by its name, as the server does.
import type { JobworkSubcomponent, JobworkEntrySub } from '../../types/database';

export const subKey = (name: string) => name.trim().toLowerCase();
/** The unit as the Receive box and the timeline say it: m, heads, pcs. */
export const subUnitWord = (u: string) => (u === 'Meter' ? 'm' : u === 'Head' ? 'heads' : 'pcs');
const r2 = (v: number) => Math.round(v * 100) / 100;

/** Received so far, by sub-component name, over every receipt of the job. */
export function subsBack(entries: { kind: string; subs?: JobworkEntrySub[] | null }[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const e of entries) if (e.kind === 'in') for (const s of e.subs ?? []) out[subKey(s.name)] = r2((out[subKey(s.name)] ?? 0) + Number(s.qty));
  return out;
}

/** The job's sub-components, one line per name (a name listed twice counts once, with both numbers). */
export function subsToMake(rows: JobworkSubcomponent[]): { name: string; unit: string; qty: number }[] {
  const out: { name: string; unit: string; qty: number }[] = [];
  for (const r of rows) {
    const hit = out.find(x => subKey(x.name) === subKey(r.name));
    if (hit) hit.qty = r2(hit.qty + Number(r.qty)); else if (r.name.trim()) out.push({ name: r.name.trim(), unit: r.unit, qty: Number(r.qty) });
  }
  return out;
}

/** One receipt's sub-components as a line: "Kali 48 m, Blouse 20 heads". */
export const subsText = (subs: JobworkEntrySub[] | null | undefined) =>
  (subs ?? []).map(s => `${s.name} ${r2(Number(s.qty))} ${subUnitWord(s.unit)}`).join(', ');
