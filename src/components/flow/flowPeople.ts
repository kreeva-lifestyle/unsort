// Several people on one step (owner, 7 Dec 2026: a batch is often stitched by
// two or three tailors). `step.people` holds each name with their share;
// when it is used, the step's `assignee` is the names joined and `qty_done`
// the sum of what each has done — peoplePatch() builds that in one save so
// the two never drift. An empty list is the old single-name step.
import type { FlowPerson, FlowStep, FlowStepStatus } from '../../types/flow';

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const list = (s: Pick<FlowStep, 'people'>): FlowPerson[] => (Array.isArray(s.people) ? s.people : []);

/** Everyone named on a step: the list, or the single assignee. */
export const namesOf = (s: Pick<FlowStep, 'people' | 'assignee'>): string[] => {
  const p = list(s).map(x => x.name.trim()).filter(Boolean);
  return p.length ? [...new Set(p)] : s.assignee ? [s.assignee] : [];
};

/** A step seen as one line per person, each with their own planned / done (for "Next up"). A person who has finished their share is left out. */
export function perPerson<S extends FlowStep>(s: S): S[] {
  const p = list(s).filter(x => x.name.trim());
  if (!p.length) return s.assignee ? [s] : [];
  return p.filter(x => !(x.planned && x.done >= x.planned))
    .map(x => ({ ...s, assignee: x.name.trim(), title: x.size ? `${s.title || ''} ${x.size}`.trim() : s.title, qty_planned: x.planned, qty_done: x.done }));
}

/** The save for a changed list: the list itself plus the assignee, done total and status that follow from it. */
export function peoplePatch(step: FlowStep, next: FlowPerson[]): Partial<FlowStep> {
  const people = next.map(p => ({ name: p.name.trim(), planned: p.planned == null ? null : r3(p.planned), done: r3(p.done || 0), ...(p.size ? { size: p.size } : {}) }));
  const named = people.filter(p => p.name);
  const done = r3(people.reduce((s, p) => s + p.done, 0));
  const status: { status?: FlowStepStatus } = step.qty_planned && done >= Number(step.qty_planned) ? { status: 'done' } : done > 0 && step.status === 'planned' ? { status: 'active' } : {};
  return { people, assignee: named.length ? [...new Set(named.map(p => p.name))].join(', ') : null, ...(people.length ? { qty_done: done, ...status } : {}) };
}

/** What is planned across the list, or null when nobody has a number. */
export const plannedSum = (people: FlowPerson[]): number | null =>
  people.some(p => p.planned != null) ? r3(people.reduce((s, p) => s + (p.planned || 0), 0)) : null;
