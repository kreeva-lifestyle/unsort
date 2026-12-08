// The history of a Ready stock step: one row for each lot that reached stock
// (owner, 7 Dec 2026: "ready stock step should have the history of when and
// how much stock is there"). The step's own Done is kept by the database as
// the total of these rows (trigger flow_stock_entries_sync) — stepAfter()
// only mirrors that rule so the canvas shows it without a reload.
import { supabase } from '../../lib/supabase';
import { logSwallowed } from '../../lib/errorLogger';
import type { SizeLot } from './flowSizes';
import type { FlowStep, FlowStockEntry, FlowStepStatus } from '../../types/flow';

const COLS = 'id, pipeline_id, step_id, entry_date, size, qty, note, entered_by, created_by, created_at';
const must = <T,>(r: { data: T | null; error: unknown }): T => { if (r.error) throw r.error; return r.data as T; };

/** Oldest first, as the lots came in. */
export async function listStock(stepId: string): Promise<FlowStockEntry[]> {
  return must(await supabase.from('flow_stock_entries').select(COLS).eq('step_id', stepId)
    .order('entry_date').order('created_at').limit(500)) as FlowStockEntry[];
}
/** One row for each size that came in the lot (one row in all for a design without sizes). */
export async function addStock(step: Pick<FlowStep, 'id' | 'pipeline_id'>, e: { date: string; lots: SizeLot[]; note: string }): Promise<FlowStockEntry[]> {
  return must(await supabase.from('flow_stock_entries')
    .insert(e.lots.map(l => ({ pipeline_id: step.pipeline_id, step_id: step.id, entry_date: e.date, size: l.size, qty: l.qty, note: e.note.trim() || null })))
    .select(COLS)) as FlowStockEntry[];
}
export async function removeStock(id: string): Promise<void> { must(await supabase.from('flow_stock_entries').delete().eq('id', id).select('id')); }

/** id → name of whoever entered each lot. A failed look-up only costs the names. */
export async function stockNames(rows: { created_by: string | null }[]): Promise<Record<string, string>> {
  const ids = [...new Set(rows.map(r => r.created_by).filter((x): x is string => !!x))];
  const names: Record<string, string> = {};
  if (!ids.length) return names;
  const { data, error } = await supabase.from('profiles').select('id, full_name').in('id', ids);
  if (error) { logSwallowed('flow: stock entry names', error); return names; }
  for (const u of (data ?? []) as { id: string; full_name: string | null }[]) names[u.id] = u.full_name?.trim() || 'User';
  return names;
}

export const stockTotal = (rows: FlowStockEntry[]): number => Math.round(rows.reduce((s, r) => s + Number(r.qty), 0) * 1000) / 1000;

/** What the database makes of the step once its lots are `rows` (same rule as the trigger). */
export function stepAfter(step: FlowStep, rows: FlowStockEntry[]): { qty_done: number; status: FlowStepStatus } {
  const sum = stockTotal(rows), plan = Number(step.qty_planned) || 0;
  const status: FlowStepStatus = plan > 0 && sum >= plan ? 'done' : sum > 0 && step.status === 'planned' ? 'active'
    : step.status === 'done' && plan > 0 && sum < plan ? 'active' : step.status;
  return { qty_done: sum, status };
}

/** Today in India, as yyyy-mm-dd. */
export const todayIST = (): string => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
export const fmtDate = (d: string): string => new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
