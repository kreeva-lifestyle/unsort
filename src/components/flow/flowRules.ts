// The rules the pipeline screen checks before it saves a status, in the words
// the database uses when it refuses the same thing (migration 20261209100000;
// owner, 9 Dec 2026). The database is the judge: these only say it sooner.
//   - A purchase order or job work step follows its order. Nobody types its
//     status: Done when the order is received, In progress until then.
//   - A pipeline starts only when every such step has its order linked.
//   - A pipeline is marked done only when every planned set is through its
//     last counting step: Ready stock if it has one, else QC.
//   - One cutting master on the floor: a cutting card with no name is his.
import { KINDS } from './flowModel';
import { peoplePatch } from './flowPeople';
import type { FlowPipeline, FlowStep } from '../../types/flow';

const n = (v: number) => Number(v).toLocaleString('en-IN', { maximumFractionDigits: 3 });

/** A purchase order or job work step: its Done and status come from the linked order. */
export const followsOrder = (s: Pick<FlowStep, 'kind'>): boolean => s.kind === 'po' || s.kind === 'jobwork';
const linked = (s: FlowStep): boolean => !!(s.kind === 'po' ? s.po_id : s.jobwork_order_id);

/** Why the pipeline cannot start yet ('' = it can): the steps whose order is not linked. */
export function startBlock(steps: FlowStep[]): string {
  const open = steps.filter(s => followsOrder(s) && !linked(s)).sort((a, b) => a.x - b.x || a.y - b.y).map(s => s.title.trim() || KINDS[s.kind].label);
  return open.length ? `The pipeline cannot start yet — no order is linked on: ${open.join(', ')}. Open the step and link its purchase order or job work.` : '';
}

/** Why the pipeline cannot be marked done yet ('' = it can): the sets still short of the plan. */
export function doneBlock(p: Pick<FlowPipeline, 'pieces'>, steps: FlowStep[]): string {
  const kind = steps.some(s => s.kind === 'stock') ? 'stock' : steps.some(s => s.kind === 'qc') ? 'qc' : null;
  if (!kind) return '';
  const of = steps.filter(s => s.kind === kind);
  const done = of.reduce((t, s) => t + Number(s.qty_done || 0), 0);
  const plan = p.pieces ?? (of.some(s => s.qty_planned != null) ? of.reduce((t, s) => t + Number(s.qty_planned || 0), 0) : null);
  if (!plan || plan <= 0 || done >= plan) return '';
  return `The pipeline cannot be marked done yet — ${n(done)} of ${n(plan)} sets ${kind === 'stock' ? 'are in ready stock' : 'have passed QC'}. Finish the rest, or lower the planned pieces if some sets will not be made.`;
}

/** The save that puts the floor's only cutting master on a cutting step with no name (its cards, or the step itself). null = nothing to fill. */
export function onlyMasterPatch(step: FlowStep, name: string): Partial<FlowStep> | null {
  if (step.kind !== 'cutting' || !name.trim()) return null;
  const cards = step.people ?? [];
  if (cards.length) return cards.some(c => !c.name.trim()) ? peoplePatch(step, cards.map(c => (c.name.trim() ? c : { ...c, name }))) : null;
  return step.assignee?.trim() ? null : { assignee: name };
}
