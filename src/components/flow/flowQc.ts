// QC counts whole sets (owner, 7 Dec 2026: "the QC dept receives everything
// of component for a SKU… enter the component and which tailor gave that
// also. This way we can keep track of whole set"). A design is several
// pieces — lehenga, blouse, dupatta — that reach QC separately. Each receipt
// says which component, how many, and who gave them; a whole set needs one of
// each, so the sets are the smallest total among the components. The
// database keeps the step's Done as that number (flow_qc_sets and its
// triggers); qcStats() is the same sum for the screen, plus what is short,
// what is lying loose without a partner, and what each person has given.
import { supabase } from '../../lib/supabase';
import { canonicalComponent } from '../../lib/componentNames';
import { bySize, type SizeLot } from './flowSizes';
import type { FlowStep, FlowQcReceipt, FlowStepStatus } from '../../types/flow';

const COLS = 'id, pipeline_id, step_id, component, giver, size, qty, entry_date, note, entered_by, created_by, created_at';
const must = <T,>(r: { data: T | null; error: unknown }): T => { if (r.error) throw r.error; return r.data as T; };
const r3 = (v: number) => Math.round(v * 1000) / 1000;
/** A component as it is stored and compared: capitals, usual spelling. */
export const comp = (name: string): string => canonicalComponent(name);

/** Oldest first. */
export async function listQc(stepId: string): Promise<FlowQcReceipt[]> {
  return must(await supabase.from('flow_qc_receipts').select(COLS).eq('step_id', stepId).order('entry_date').order('created_at').limit(1000)) as FlowQcReceipt[];
}
/** One receipt for each component handed over together (a tailor who brings lehengas and blouses in one go). */
export async function addQc(step: Pick<FlowStep, 'id' | 'pipeline_id'>, e: { components: string[]; giver: string; lots: SizeLot[]; date: string; note: string }): Promise<FlowQcReceipt[]> {
  return must(await supabase.from('flow_qc_receipts').insert(e.components.flatMap(c => e.lots.map(l => ({
    pipeline_id: step.pipeline_id, step_id: step.id, component: comp(c), giver: e.giver.trim() || null, size: l.size, qty: l.qty, entry_date: e.date, note: e.note.trim() || null,
  })))).select(COLS)) as FlowQcReceipt[];
}
export async function removeQc(id: string): Promise<void> { must(await supabase.from('flow_qc_receipts').delete().eq('id', id).select('id')); }

export interface QcLine {
  name: string; got: number; short: number; loose: number;
  /** "S 4 · M 8" when its pieces carry sizes, else ''. */
  sizes: string;
  /** Pieces of a sized component entered without a size — not counted in the sets. */
  unsized: number;
}
export interface QcStats {
  /** The set's components (the step's list, or what has been received when it has none). */
  lines: QcLine[];
  /** Received components that are not part of the set. */
  extra: QcLine[];
  sets: number;
  /** Whole sets size by size ("S 4 · M 8"), '' when nothing carries a size. */
  setSizes: string;
  /** giver → component → pieces, biggest giver first. */
  givers: { name: string; parts: { name: string; qty: number }[] }[];
}

/** Same counting as flow_qc_sets in the database: a component with any sized receipt is matched size by size (its
 *  unsized pieces are left out); a component with no sized receipt caps the sets by its total. */
export function qcStats(components: string[], rows: FlowQcReceipt[], planned: number | null, order: string[] = []): QcStats {
  const tot = new Map<string, number>(), sz = new Map<string, Map<string, number>>();
  for (const r of rows) {
    const c = comp(r.component), s = (r.size || '').trim().toUpperCase(), q = Number(r.qty);
    tot.set(c, r3((tot.get(c) || 0) + q));
    if (s) { const m = sz.get(c) || new Map<string, number>(); m.set(s, r3((m.get(s) || 0) + q)); sz.set(c, m); }
  }
  const set = [...new Set(components.map(comp).filter(Boolean))];
  const want = set.length ? set : [...tot.keys()];
  const sized = want.filter(c => sz.has(c)), free = want.filter(c => !sz.has(c));
  const sizes = [...new Set(sized.flatMap(c => [...sz.get(c)!.keys()]))];
  const per = sizes.map(s => ({ size: s, qty: Math.min(...sized.map(c => sz.get(c)!.get(s) || 0)) }));
  const sizedSets = r3(per.reduce((a, x) => a + x.qty, 0));
  const freeCap = free.length ? Math.min(...free.map(c => tot.get(c) || 0)) : null;
  const sets = !want.length ? 0 : sized.length ? Math.min(sizedSets, freeCap ?? sizedSets) : freeCap ?? 0;
  const counted = (c: string) => (sz.has(c) ? r3([...sz.get(c)!.values()].reduce((a, b) => a + b, 0)) : tot.get(c) || 0);
  const target = planned && planned > 0 ? planned : Math.max(0, ...want.map(counted));
  const line = (name: string): QcLine => {
    const g = tot.get(name) || 0;
    return { name, got: g, short: r3(Math.max(0, target - counted(name))), loose: r3(Math.max(0, g - sets)), unsized: r3(g - counted(name)),
      sizes: bySize(rows.filter(r => comp(r.component) === name && r.size), order) };
  };
  const by = new Map<string, Map<string, number>>();
  for (const r of rows) {
    const who = r.giver?.trim() || 'Not named', m = by.get(who) || new Map<string, number>();
    m.set(comp(r.component), r3((m.get(comp(r.component)) || 0) + Number(r.qty))); by.set(who, m);
  }
  const givers = [...by.entries()].map(([name, m]) => ({ name, parts: [...m.entries()].map(([n, qty]) => ({ name: n, qty })) }))
    .sort((a, b) => b.parts.reduce((s, x) => s + x.qty, 0) - a.parts.reduce((s, x) => s + x.qty, 0));
  return { lines: want.map(line), extra: [...tot.keys()].filter(c => !want.includes(c)).map(line), sets: r3(sets),
    setSizes: bySize(per.filter(x => x.qty > 0), order), givers };
}

/** What the database makes of the step once its receipts are `rows` (same rule as the triggers). */
export function stepAfterQc(step: FlowStep, components: string[], rows: FlowQcReceipt[]): Partial<FlowStep> {
  if (!rows.length) return {};
  const sets = qcStats(components, rows, null).sets, plan = Number(step.qty_planned) || 0;
  const status: FlowStepStatus = plan > 0 && sets >= plan ? 'done' : step.status === 'planned' ? 'active' : step.status === 'done' && plan > 0 && sets < plan ? 'active' : step.status;
  return { qty_done: sets, status };
}
