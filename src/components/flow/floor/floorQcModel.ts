// What the QC and ready-stock screens work out: who holds work (each
// tailor's open job), the whole sets on every running pipeline (the same
// counting as the QC step on the pipeline screen — qcStats), the pieces that
// get no cutting or stitching, and how much can still go to stock, size by
// size. The server checks every limit again. Pure.
import { qcStats, type QcStats } from '../flowQc';
import { bySize } from '../flowSizes';
import type { FlowQcReceipt } from '../../../types/flow';
import type { FloorData, FloorPipe, FloorQc, FloorStep } from './floorApi';
import { lc, r3, sizeOrder, stitchJobs, up, type TailorJob } from './floorModel';

/** Each tailor's open job — the only one QC can take pieces for. */
export const holders = (d: FloorData): TailorJob[] => stitchJobs(d).filter(j => j.job.seq === 1);
/** Tailors on the list with nothing to hand in. */
export const idleTailors = (d: FloorData): string[] => d.tailors.filter(n => !d.jobs.some(j => j.who_key === lc(n)));

export interface QcPipe { pipe: FloorPipe; step: FloorStep; planned: number | null; order: string[]; stats: QcStats; idle: string[] }
/** The set's pieces that get no cutting and no stitching: QC counts them when they come from the store. Empty when
 *  the cards name no piece (a whole-set card covers every piece) or there are no cards. */
export function noWork(pipe: FloorPipe, qcStep: FloorStep): string[] {
  const cards = pipe.steps.filter(s => s.kind === 'cutting' || s.kind === 'stitching').flatMap(s => s.people);
  if (!cards.length || cards.some(c => !up(c.component))) return [];
  const made = new Set(cards.map(c => up(c.component)));
  return [...new Set(qcStep.components.map(up).filter(Boolean))].filter(c => !made.has(c));
}
/** Every running pipeline that has a QC step, with its sets counted. */
export function qcPipes(d: FloorData): QcPipe[] {
  return d.pipelines.filter(p => p.status === 'running').flatMap(pipe => {
    const step = pipe.steps.find(s => s.kind === 'qc');
    if (!step) return [];
    const planned = step.qty_planned ?? pipe.pieces ?? null, order = sizeOrder(pipe, pipe.qc.map(r => r.size));
    return [{ pipe, step, planned, order, idle: noWork(pipe, step), stats: qcStats(step.components, pipe.qc as unknown as FlowQcReceipt[], planned, order) }];
  });
}
/** Today's receipts and every receipt, newest first, with the pipeline each belongs to. */
export function qcHistory(d: FloorData) {
  const rows = d.pipelines.flatMap(pipe => pipe.qc.map(r => ({ r, pipe })))
    .sort((a, b) => b.r.entry_date.localeCompare(a.r.entry_date) || b.r.created_at.localeCompare(a.r.created_at));
  const today = rows.filter(x => x.r.entry_date === d.today);
  const by = new Map<string, Map<string, number>>();
  for (const { r } of today) { const who = r.giver?.trim() || '—', m = by.get(who) ?? new Map<string, number>(); m.set(up(r.component), r3((m.get(up(r.component)) || 0) + Number(r.qty))); by.set(who, m); }
  return { rows, todayQty: r3(today.reduce((t, x) => t + Number(x.r.qty), 0)), givers: [...by.entries()].map(([name, m]) => ({ name, parts: [...m.entries()].map(([component, qty]) => ({ component, qty })) })) };
}

/** Whole sets size by size (flow_qc_size_sets in the database): for each size, the smallest count among the pieces
 *  that are received by size. null when the design is not counted by size. */
export function sizeSets(components: string[], rows: FloorQc[]): Map<string, number> | null {
  const sz = new Map<string, Map<string, number>>(), seen = new Set<string>();
  for (const r of rows) {
    const c = up(r.component), s = up(r.size);
    seen.add(c);
    if (!s) continue;
    const m = sz.get(c) ?? new Map<string, number>();
    m.set(s, r3((m.get(s) || 0) + Number(r.qty))); sz.set(c, m);
  }
  const set = [...new Set(components.map(up).filter(Boolean))], want = set.length ? set : [...seen];
  const sized = want.filter(c => sz.has(c));
  if (!sized.length) return null;
  const sizes = [...new Set(sized.flatMap(c => [...sz.get(c)!.keys()]))];
  return new Map(sizes.map(s => [s, Math.min(...sized.map(c => sz.get(c)!.get(s) || 0))]));
}

/** One box on "add to ready stock": how many of that size can still go (null = no limit known). */
export interface CanGo { size: string; can: number | null; inStock: number }
export interface StockPipe {
  pipe: FloorPipe; step: FloorStep; planned: number | null;
  /** Whole sets QC has passed; null when the pipeline has no QC step (then nothing limits stock). */
  passed: number | null;
  inStock: number;
  /** What can still go in all; null = not limited. */
  canTotal: number | null;
  rows: CanGo[];
  /** "S 5 · M 2" already in stock, '' when the lots carry no size. */
  inBySize: string;
}
export function stockPipes(d: FloorData): StockPipe[] {
  return d.pipelines.filter(p => p.status === 'running').flatMap((pipe): StockPipe[] => {
    const step = pipe.steps.find(s => s.kind === 'stock');
    if (!step) return [];
    const qc = pipe.steps.filter(s => s.kind === 'qc'), order = sizeOrder(pipe, [...pipe.qc.map(r => r.size), ...pipe.stock.map(l => l.size)]);
    const inStock = r3(pipe.stock.reduce((t, l) => t + Number(l.qty), 0));
    const inOf = (size: string) => r3(pipe.stock.filter(l => up(l.size) === size).reduce((t, l) => t + Number(l.qty), 0));
    const base = { pipe, step, planned: step.qty_planned ?? pipe.pieces ?? null, inStock, inBySize: bySize(pipe.stock, order) };
    if (!qc.length) return [{ ...base, passed: null, canTotal: null, rows: (order.length ? order : ['']).map(size => ({ size, can: null, inStock: inOf(size) })) }];
    const passed = r3(qc.reduce((t, s) => t + (Number(s.qty_done) || 0), 0)), canTotal = Math.max(0, r3(passed - inStock));
    const per = sizeSets(qc.flatMap(s => s.components), pipe.qc);
    const rows: CanGo[] = per
      ? [...order.filter(s => per.has(s)), ...[...per.keys()].filter(s => !order.includes(s)).sort()].map(size => ({ size, can: Math.min(canTotal, Math.max(0, r3((per.get(size) || 0) - inOf(size)))), inStock: inOf(size) }))
      : [{ size: '', can: canTotal, inStock }];
    return [{ ...base, passed, canTotal, rows }];
  });
}
/** Ready-stock history: every lot, newest first, and the pipelines finished lately. */
export function stockHistory(d: FloorData) {
  const rows = d.pipelines.flatMap(pipe => pipe.stock.map(l => ({ l, pipe })))
    .sort((a, b) => b.l.entry_date.localeCompare(a.l.entry_date) || b.l.created_at.localeCompare(a.l.created_at));
  return { rows, done: d.pipelines.filter(p => p.status === 'done' && p.stock.length > 0) };
}
