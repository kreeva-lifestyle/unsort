// What the tailor's and the cutting master's screens work out from the
// pipelines the server handed over. The order of jobs and which one is open
// are the server's (flow_floor_stitch_jobs / flow_floor_cut_queue); this file
// only turns cards into rows by size and collects what a job waits for. Pure.
import { parseSplit } from '../flowSizes';
import type { FlowKind, FlowPerson, FlowStepStatus } from '../../../types/flow';
import type { CutJob, FloorData, FloorFile, FloorPipe, FloorQc, FloorStep, StitchJob } from './floorApi';

export const up = (s: string | null | undefined): string => (s || '').trim().toUpperCase();
export const lc = (s: string | null | undefined): string => (s || '').trim().toLowerCase();
export const r3 = (v: number): number => Math.round(v * 1000) / 1000;

/** The design's sizes in the pipeline's own order: its size plan, then any other size seen. */
export function sizeOrder(p: Pick<FloorPipe, 'sizes'>, more: (string | null | undefined)[] = []): string[] {
  const plan = parseSplit(p.sizes).map(l => l.size as string);
  return [...plan, ...[...new Set(more.map(up).filter(Boolean))].filter(s => !plan.includes(s)).sort()];
}

/** One size of a job: what was planned, what is done, what is left. size '' = no size. Planned is the total of the
 *  cards that carry a number — null only when none does (plannedSum on the pipeline screen). */
export interface SizeRow { size: string; planned: number | null; done: number; left: number }
export function sizeRows(cards: FlowPerson[], order: string[]): SizeRow[] {
  const m = new Map<string, { planned: number | null; done: number }>();
  for (const c of cards) {
    const k = up(c.size), cur = m.get(k) ?? { planned: null, done: 0 };
    m.set(k, { planned: c.planned == null ? cur.planned : r3((cur.planned ?? 0) + Number(c.planned)), done: r3(cur.done + (Number(c.done) || 0)) });
  }
  const keys = [...order.filter(s => m.has(s)), ...[...m.keys()].filter(k => !order.includes(k)).sort()];
  return keys.map(size => { const v = m.get(size)!; return { size, planned: v.planned, done: v.done, left: v.planned == null ? 0 : Math.max(0, r3(v.planned - v.done)) }; });
}
export const totals = (rows: SizeRow[]) => ({
  planned: rows.every(r => r.planned == null) ? null : r3(rows.reduce((t, r) => t + (r.planned || 0), 0)),
  done: r3(rows.reduce((t, r) => t + r.done, 0)), left: r3(rows.reduce((t, r) => t + r.left, 0)),
});
/** "M 8 · L 12" for the sizes that still have pieces left; '' when the job has no sizes. */
export const leftBySize = (rows: SizeRow[]): string => rows.some(r => r.size) ? rows.filter(r => r.left > 0).map(r => `${r.size || '—'}\u00A0${r.left}`).join(' · ') : '';

/** A step this job waits for ("Starts when" on the pipeline screen). */
export interface Wait { kind: FlowKind; title: string; status: FlowStepStatus; planned: number | null; done: number; component: string }
export function waitsFor(pipe: FloorPipe, step: FloorStep, component = ''): Wait[] {
  return pipe.edges.filter(e => e.to_step === step.id).flatMap(e => {
    const f = pipe.steps.find(s => s.id === e.from_step);
    if (!f) return [];
    if (f.kind === 'cutting' && f.people.length) {
      // the cutting of this job's own piece (a cutting card for the whole set stands for every piece)
      const t = totals(sizeRows(f.people.filter(c => !component || !up(c.component) || up(c.component) === component), []));
      const status: FlowStepStatus = t.planned != null && t.planned > 0 && t.done >= t.planned ? 'done' : f.status === 'blocked' ? 'blocked' : t.done > 0 ? 'active' : 'planned';
      return [{ kind: f.kind, title: f.title, status, planned: t.planned, done: t.done, component }];
    }
    return [{ kind: f.kind, title: f.title, status: f.status, planned: f.qty_planned, done: Number(f.qty_done) || 0, component: '' }];
  });
}
export const filesFor = (pipe: FloorPipe, step: FloorStep): FloorFile[] => pipe.files.filter(f => !f.step_id || f.step_id === step.id);

// ── Tailor ──────────────────────────────────────────────────────────────────
export interface TailorJob { job: StitchJob; pipe: FloorPipe; step: FloorStep; rows: SizeRow[]; planned: number | null; done: number; left: number; waits: Wait[]; files: FloorFile[] }
/** A person's cards for one piece on a step. */
export const cardsOf = (step: FloorStep, whoKey: string, component: string): FlowPerson[] =>
  step.people.filter(c => lc(c.name) === whoKey && up(c.component) === component);

/** The jobs in the server's order: [0] is the one he is on. */
export function stitchJobs(d: FloorData, whoKey?: string): TailorJob[] {
  return d.jobs.filter(j => !whoKey || j.who_key === whoKey).sort((a, b) => a.who_key.localeCompare(b.who_key) || a.seq - b.seq).flatMap(job => {
    const pipe = d.pipelines.find(p => p.id === job.pipeline_id), step = pipe?.steps.find(s => s.id === job.step_id);
    if (!pipe || !step) return [];
    const cards = cardsOf(step, job.who_key, job.component);
    const rows = sizeRows(cards, sizeOrder(pipe, cards.map(c => c.size)));
    return [{ job, pipe, step, rows, ...totals(rows), waits: waitsFor(pipe, step, job.component), files: filesFor(pipe, step) }];
  });
}

export interface Passed { r: FloorQc; pipe: FloorPipe }
export interface Finished { pipe: FloorPipe; component: string; planned: number; done: number; date: string | null }
/** A tailor's history: what QC wrote down from him, and the jobs fully passed. */
export function tailorHistory(d: FloorData) {
  const month = d.today.slice(0, 7);
  const passed: Passed[] = d.pipelines.flatMap(pipe => pipe.qc.map(r => ({ r, pipe })))
    .sort((a, b) => b.r.entry_date.localeCompare(a.r.entry_date) || b.r.created_at.localeCompare(a.r.created_at));
  const finished: Finished[] = d.pipelines.flatMap(pipe => pipe.steps.filter(s => s.kind === 'stitching').flatMap(s =>
    [...new Set(s.people.map(c => up(c.component)))].flatMap(component => {
      const t = totals(sizeRows(s.people.filter(c => up(c.component) === component), []));
      if (!(t.planned && t.done >= t.planned)) return [];
      const dates = pipe.qc.filter(r => !component || up(r.component) === component).map(r => r.entry_date).sort();
      return [{ pipe, component, planned: t.planned, done: t.done, date: dates[dates.length - 1] ?? null }];
    }))).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  return {
    passed, finished,
    monthPassed: r3(passed.filter(x => x.r.entry_date.startsWith(month)).reduce((t, x) => t + Number(x.r.qty), 0)),
    monthFinished: finished.filter(f => f.date?.startsWith(month)).length,
  };
}

// ── Cutting master ──────────────────────────────────────────────────────────
export interface CutLine { component: string; rows: SizeRow[]; planned: number | null; done: number; left: number }
export interface CutView { job: CutJob; pipe: FloorPipe; step: FloorStep; lines: CutLine[]; waits: Wait[]; files: FloorFile[] }

/** What to cut on a step, piece by piece. The cards are the plan. Only a step whose cards carry no number at all (no
 *  cards, or cards an entry added) is cut as whole sets against the pipeline's own size plan: one row for each of its
 *  sizes, or one row in all for a design without sizes. */
export function cutLines(pipe: FloorPipe, step: FloorStep): CutLine[] {
  const order = sizeOrder(pipe, step.people.map(c => c.size));
  const comps = [...new Set(step.people.map(c => up(c.component)))];
  if (comps.some(Boolean) || step.people.some(c => c.planned != null)) return comps.map(component => { const rows = sizeRows(step.people.filter(c => up(c.component) === component), order); return { component, rows, ...totals(rows) }; });
  const plan = parseSplit(pipe.sizes);
  const want: { size: string; qty: number | null }[] = plan.length ? plan.map(l => ({ size: l.size as string, qty: l.qty })) : [{ size: '', qty: step.qty_planned ?? pipe.pieces ?? null }];
  const got = sizeRows(step.people, order);
  const rows: SizeRow[] = [...want.map(w => {
    const g = got.find(x => x.size === w.size), planned = g?.planned ?? w.qty, done = g?.done ?? 0;
    return { size: w.size, planned, done, left: planned == null ? 0 : Math.max(0, r3(planned - done)) };
  }), ...got.filter(g => !want.some(w => w.size === g.size))];
  return [{ component: '', rows, ...totals(rows) }];
}

/** The queue in the server's order: [0] is what to cut now. */
export function cutQueue(d: FloorData): CutView[] {
  return d.queue.slice().sort((a, b) => a.seq - b.seq).flatMap(job => {
    const pipe = d.pipelines.find(p => p.id === job.pipeline_id), step = pipe?.steps.find(s => s.id === job.step_id);
    return pipe && step ? [{ job, pipe, step, lines: cutLines(pipe, step), waits: waitsFor(pipe, step), files: filesFor(pipe, step) }] : [];
  });
}

/** One tap on a save button: a piece (or whole sets), a date and its sizes ("30 पीस · दुपट्टा · S 6 · M 12 · L 12").
 *  The sizes saved together share their time stamp, so they are shown as one. */
export interface Save { key: string; pipe: FloorPipe; component: string; giver: string; by: string; date: string; qty: number; sizes: string; note: string }
type Entry = { step_id: string; component?: string | null; giver?: string | null; size: string | null; qty: number; entry_date: string; created_at: string; entered_by: string | null; note?: string | null; client_key?: string | null };
export function saves(rows: { pipe: FloorPipe; e: Entry }[]): Save[] {
  const sorted = rows.slice().sort((a, b) => b.e.entry_date.localeCompare(a.e.entry_date) || b.e.created_at.localeCompare(a.e.created_at));
  const groups = new Map<string, { pipe: FloorPipe; e: Entry }[]>();
  for (const x of sorted) { const k = [x.pipe.id, x.e.step_id, up(x.e.component), lc(x.e.giver), x.e.entry_date, x.e.created_at].join('|'); groups.set(k, [...(groups.get(k) ?? []), x]); }
  return [...groups.entries()].map(([key, g]) => {
    const order = sizeOrder(g[0].pipe, g.map(x => x.e.size));
    const sized = g.filter(x => up(x.e.size)).sort((a, b) => order.indexOf(up(a.e.size)) - order.indexOf(up(b.e.size)));
    return {
      key, pipe: g[0].pipe, component: up(g[0].e.component), giver: (g[0].e.giver || '').trim(), by: (g[0].e.entered_by || '').trim(), date: g[0].e.entry_date, note: (g[0].e.note || '').trim(),
      qty: r3(g.reduce((t, x) => t + Number(x.e.qty), 0)),
      sizes: sized.length > 1 || sized.length < g.length ? sized.map(x => `${up(x.e.size)} ${Number(x.e.qty)}`).join(' · ') : sized.map(x => up(x.e.size)).join(''),
    };
  });
}
/** The rows one save wrote (found by its key), as one line. undefined when the picture does not hold them. */
export const savedBy = (pipe: FloorPipe | undefined, rows: Entry[] | undefined, key: string): Save[] =>
  pipe && rows ? saves(rows.filter(e => e.client_key === key).map(e => ({ pipe, e }))) : [];
/** "S 5" / "S 1 · M 2" — a save's sizes with their numbers, also when it was one size. */
export const sizesFull = (x: Pick<Save, 'sizes' | 'qty'>): string => (x.sizes && !x.sizes.includes(' ') ? `${x.sizes} ${x.qty}` : x.sizes);
/** "ब्लाउज़ L" / "दुपट्टा · S 6 · M 12" — a save's sizes after its piece. */
export const sizesAfter = (sizes: string): string => !sizes ? '' : sizes.includes(' ') ? ` · ${sizes}` : ` ${sizes}`;

/** His own entries, newest first, with what he cut this week (Monday to today) and the cuttings finished. */
export function cutHistory(d: FloorData) {
  const rows = d.pipelines.flatMap(pipe => pipe.cuts.map(e => ({ e, pipe })));
  const t = new Date(d.today + 'T00:00:00Z');
  const monday = new Date(t.getTime() - ((t.getUTCDay() + 6) % 7) * 86400000).toISOString().slice(0, 10);
  return {
    saves: saves(rows), week: r3(rows.filter(x => x.e.entry_date >= monday).reduce((s, x) => s + Number(x.e.qty), 0)),
    finished: d.pipelines.filter(p => p.cuts.length > 0 && p.steps.some(s => s.kind === 'cutting' && s.status === 'done')).length,
  };
}
/** The tailors who will stitch a piece of this pipeline (their cards name it, or the whole set). */
export const stitchersOf = (pipe: FloorPipe, component: string): string[] => [...new Set(pipe.steps.filter(s => s.kind === 'stitching')
  .flatMap(s => s.people.filter(c => c.name.trim() && (!component || !up(c.component) || up(c.component) === component)).map(c => c.name.trim())))];
