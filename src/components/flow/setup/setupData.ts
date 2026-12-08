// Reads and writes for Flow's floor setup: the Flow people (who can sign in
// on the floor screens, and as what) and the work order of the running
// pipelines. A person's phone number and PIN live in two tables (the PIN is
// closed to every client), so adding a person and changing their sign-in go
// through flow_person_add() / flow_person_set_login(). The order is many rows
// at once, so it goes through flow_set_work_order() in one go.
import { supabase } from '../../../lib/supabase';
import type { FloorKind, FloorLoginState, FloorPerson, FlowPipelineStatus } from '../../../types/flow';

const COLS = 'id, name, kind, phone, is_active, created_by, created_at, updated_at';
const must = <T,>(r: { data: T | null; error: unknown }): T => { if (r.error) throw r.error; return r.data as T; };

export async function listPeople(): Promise<FloorPerson[]> {
  return must(await supabase.from('flow_people').select(COLS).order('name').limit(500)) as FloorPerson[];
}
/** Add a person; with a phone number and PIN they can sign in at once (only admin and managers may give those). */
export async function addPerson(name: string, kind: FloorKind, phone = '', pin = ''): Promise<FloorPerson> {
  return must(await supabase.rpc('flow_person_add', { p_name: name.trim(), p_kind: kind, p_phone: phone || null, p_pin: pin || null })) as FloorPerson;
}
/** A person's number and PIN. An empty PIN keeps the one the number has; an empty number takes the sign-in away. */
export async function setLogin(id: string, phone: string, pin: string): Promise<void> {
  const { error } = await supabase.rpc('flow_person_set_login', { p_person: id, p_phone: phone, p_pin: pin || null });
  if (error) throw error;
}
/** The state of every sign-in, by phone number. */
export async function loginStates(): Promise<Record<string, FloorLoginState>> {
  const rows = must(await supabase.rpc('flow_login_status')) as FloorLoginState[];
  return Object.fromEntries(rows.map(r => [r.phone, r]));
}
export async function removePerson(id: string): Promise<void> { must(await supabase.from('flow_people').delete().eq('id', id).select('id')); }

export interface OrderRow { id: string; flow_number: number; title: string; sku: string | null; pieces: number | null; due_date: string | null; work_rank: number | null; cut_started_at: string | null; status: FlowPipelineStatus }
/** The running pipelines in the order the floor sees them. First the ones whose cutting has started, in the order it
 *  started: their place is fixed (owner, 8 Dec 2026). Then the rest: admin's order, then due date, then number. */
export async function listRunning(): Promise<OrderRow[]> {
  const rows = must(await supabase.from('flow_pipelines').select('id, flow_number, title, sku, pieces, due_date, work_rank, cut_started_at, status').eq('status', 'running').limit(300)) as OrderRow[];
  const fixed = rows.filter(r => r.cut_started_at).sort((a, b) => Date.parse(a.cut_started_at as string) - Date.parse(b.cut_started_at as string) || byDue(a, b));
  const open = rows.filter(r => !r.cut_started_at).sort(byDue).sort((a, b) => (a.work_rank ?? 1e9) - (b.work_rank ?? 1e9));
  return [...fixed, ...open];
}
export const byDue = (a: OrderRow, b: OrderRow) => (a.due_date || '9999').localeCompare(b.due_date || '9999') || a.flow_number - b.flow_number;
/** Save the order of the pipelines whose cutting has not started (first = done first). An empty list goes back to
 *  the due-date order. The database leaves a started pipeline where it is, whatever is sent. */
export async function saveOrder(ids: string[]): Promise<void> {
  const { error } = await supabase.rpc('flow_set_work_order', { p_ids: ids });
  if (error) throw error;
}
