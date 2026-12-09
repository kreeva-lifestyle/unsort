// The rules the pipeline screen checks before it saves a status, in the words
// the database uses when it refuses the same thing (migration 20261209100000;
// owner, 9 Dec 2026). The database is the judge: these only say it sooner.
//   - A purchase order or job work step follows its order. Nobody types its
//     status: Done when the order is received, In progress until then.
//   - A pipeline starts only when every such step has its order linked.
//   - The purchase order comes first (migration 20261209130000): every
//     pipeline has a purchase order step, nothing is joined before one, and
//     while one is not received no other step is Done — marked by hand it is
//     refused; finished by a count it waits as In progress and turns Done by
//     itself when the order is received.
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

const nameOf = (s: FlowStep) => s.title.trim() || KINDS[s.kind].label;
/** The purchase order steps of the pipeline that are not received yet, other than `but`. */
const openPos = (steps: FlowStep[], but?: string) => steps.filter(s => s.kind === 'po' && s.status !== 'done' && s.id !== but).sort((a, b) => a.x - b.x || a.y - b.y);

/** The open purchase order steps this step waits for before it can be Done (none for a purchase order step, or one that is Done). */
export const poWait = (step: FlowStep, steps: FlowStep[]): string[] =>
  step.kind === 'po' || step.status === 'done' ? [] : openPos(steps, step.id).map(nameOf);
/** Why this step cannot be Done yet ('' = it can): a purchase order of the pipeline is still in progress. */
export function stepDoneBlock(step: FlowStep, steps: FlowStep[]): string {
  const open = poWait(step, steps);
  return open.length ? `This step cannot be marked done yet — the purchase order is still in progress (${open.join(', ')}). It can be marked done once the order is received.` : '';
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
