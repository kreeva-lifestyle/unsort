// The rules the pipeline screen checks before it saves a status, in the words
// the database uses when it refuses the same thing (migration 20261209100000;
// owner, 9 Dec 2026). The database is the judge: these only say it sooner.
//   - A purchase order or job work step follows its order. Nobody types its
//     status: Done when the order is received, In progress until then.
//   - A pipeline starts only when every such step has its order linked.
//   - The purchase order comes first (migration 20261209130000): every
//     pipeline has a purchase order step and nothing is joined before one.
//   - Steps follow the arrows (migration 20261209150000; owner, 9 Dec 2026:
//     "A step waits only for the steps joined before it"): a step is not
//     Done before the steps joined before it are. Marked by hand it is
//     refused; finished by a count it waits as In progress and turns Done by
//     itself when they are. A step with nothing joined before it waits for
//     every purchase order of the pipeline.
//   - A pipeline is marked done only when every planned set is through its
//     last counting step: Ready stock if it has one, else QC.
//   - One cutting master on the floor: a cutting card with no name is his.
import { KINDS } from './flowModel';
import { peoplePatch } from './flowPeople';
import type { FlowEdge, FlowPipeline, FlowStep } from '../../types/flow';

const n = (v: number) => Number(v).toLocaleString('en-IN', { maximumFractionDigits: 3 });

/** A purchase order or job work step: its Done and status come from the linked order. */
export const followsOrder = (s: Pick<FlowStep, 'kind'>): boolean => s.kind === 'po' || s.kind === 'jobwork';
const linked = (s: FlowStep): boolean => !!(s.kind === 'po' ? s.po_id : s.jobwork_order_id);

const nameOf = (s: FlowStep) => s.title.trim() || KINDS[s.kind].label;
/** The purchase order steps of the pipeline that are not received yet, other than `but`. */
const openPos = (steps: FlowStep[], but?: string) => steps.filter(s => s.kind === 'po' && s.status !== 'done' && s.id !== but).sort((a, b) => a.x - b.x || a.y - b.y);

/** The steps joined before `step`: the ones whose arrow leads into it. An arrow
 *  that only loops back (QC back to Stitching for rework) is left out: the
 *  canvas is walked from where the pipeline starts (its purchase order steps
 *  and the steps nothing leads into), as flow_steps_before does in the database. */
export function stepsBefore(step: FlowStep, steps: FlowStep[], edges: FlowEdge[]): FlowStep[] {
  const es = edges.filter(e => e.from_step !== e.to_step);
  const into = (id: string) => es.filter(e => e.to_step === id).map(e => e.from_step);
  const reached = new Set<string>(), past = new Set<string>();   // past: some way to it goes through `step`
  const walk = (id: string, path: string[]) => {
    reached.add(id);
    if (path.includes(step.id)) past.add(id);
    if (path.length < 40) for (const e of es) if (e.from_step === id && !path.includes(e.to_step)) walk(e.to_step, [...path, e.to_step]);
  };
  for (const s of steps) if (s.kind === 'po' || !into(s.id).length) walk(s.id, [s.id]);
  const before = new Set(into(step.id).filter(id => reached.has(id) && !past.has(id)));
  return steps.filter(s => before.has(s.id)).sort((a, b) => a.x - b.x || a.y - b.y);
}
/** What this step waits for before it can be Done: the steps joined before it that are not Done; with nothing
 *  joined before it, every purchase order of the pipeline not received yet. None for a purchase order step, or a step that is Done. */
export function stepWaits(step: FlowStep, steps: FlowStep[], edges: FlowEdge[]): string[] {
  if (step.kind === 'po' || step.status === 'done') return [];
  const before = stepsBefore(step, steps, edges);
  return (before.length ? before.filter(s => s.status !== 'done') : openPos(steps, step.id)).map(nameOf);
}
/** Why this step cannot be Done yet ('' = it can), in the words flow_step_po_first uses. */
export function stepDoneBlock(step: FlowStep, steps: FlowStep[], edges: FlowEdge[]): string {
  const open = stepWaits(step, steps, edges);
  return open.length ? `This step cannot be marked done yet — it comes after steps that are not finished (${open.join(', ')}). It can be marked done once they are.` : '';
}
/** Why this step cannot be taken off the canvas ('' = it can): a pipeline keeps a purchase order step. */
export const removeBlock = (step: FlowStep, steps: FlowStep[]): string =>
  step.kind === 'po' && steps.filter(s => s.kind === 'po').length === 1
    ? 'Every pipeline starts with a purchase order, and this is its only one. Add another purchase order step before removing this one.' : '';
/** Why `from` cannot be joined to `to` ('' = it can): nothing comes before a purchase order. */
export const joinBlock = (from: FlowStep, to: FlowStep): string =>
  to.kind === 'po' && from.kind !== 'po' ? 'A purchase order is where a pipeline starts — no other step can be joined before it.' : '';

/** Why the pipeline cannot start yet ('' = it can): no purchase order step, or steps whose order is not linked. */
export function startBlock(steps: FlowStep[]): string {
  if (!steps.some(s => s.kind === 'po')) return 'The pipeline cannot start yet — it has no purchase order step. Every pipeline starts with a purchase order: add one from Buy and link its order.';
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
