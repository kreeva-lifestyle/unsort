// Reads and writes for Flow's floor setup: the Flow people (who can sign in
// on the floor phone, and as what) and the work order of the running
// pipelines. People are one table, written directly (RLS: active staff; only
// admin and managers remove). The order is many rows at once, so it goes
// through flow_set_work_order() in one go.
import { supabase } from '../../../lib/supabase';
import type { FloorKind, FloorPerson, FlowPipelineStatus } from '../../../types/flow';

const COLS = 'id, name, kind, is_active, created_by, created_at, updated_at';
const must = <T,>(r: { data: T | null; error: unknown }): T => { if (r.error) throw r.error; return r.data as T; };

export async function listPeople(): Promise<FloorPerson[]> {
  return must(await supabase.from('flow_people').select(COLS).order('name').limit(500)) as FloorPerson[];
}
export async function addPerson(name: string, kind: FloorKind): Promise<FloorPerson> {
  return must(await supabase.from('flow_people').insert({ name: name.trim(), kind }).select(COLS).single()) as FloorPerson;
}
export async function removePerson(id: string): Promise<void> { must(await supabase.from('flow_people').delete().eq('id', id).select('id')); }

export interface OrderRow { id: string; flow_number: number; title: string; sku: string | null; pieces: number | null; due_date: string | null; work_rank: number | null; status: FlowPipelineStatus }
/** The running pipelines in the order the floor sees them: admin's order, then due date, then pipeline number. */
export async function listRunning(): Promise<OrderRow[]> {
  const rows = must(await supabase.from('flow_pipelines').select('id, flow_number, title, sku, pieces, due_date, work_rank, status').eq('status', 'running').limit(300)) as OrderRow[];
  return rows.sort(byDue).sort((a, b) => (a.work_rank ?? 1e9) - (b.work_rank ?? 1e9));
}
export const byDue = (a: OrderRow, b: OrderRow) => (a.due_date || '9999').localeCompare(b.due_date || '9999') || a.flow_number - b.flow_number;
/** Save the order (first = done first). An empty list goes back to the due-date order. */
export async function saveOrder(ids: string[]): Promise<void> {
  const { error } = await supabase.rpc('flow_set_work_order', { p_ids: ids });
  if (error) throw error;
}
