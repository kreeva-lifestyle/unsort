// What the cutting master wrote down on the floor (flow_cut_entries): the
// list for one cutting step, and removing a wrong entry. Only the pipeline
// screen removes — the floor screens cannot (owner, 8 Dec 2026). The cards'
// Done follows these rows in the database (trigger flow_cut_entries_sync).
import { supabase } from '../../lib/supabase';
import type { FlowCutEntry } from '../../types/flow';

const COLS = 'id, pipeline_id, step_id, component, size, qty, entry_date, note, person_id, entered_by, created_by, created_at';
const must = <T,>(r: { data: T | null; error: unknown }): T => { if (r.error) throw r.error; return r.data as T; };

/** Newest first. */
export async function listCuts(stepId: string): Promise<FlowCutEntry[]> {
  return must(await supabase.from('flow_cut_entries').select(COLS).eq('step_id', stepId)
    .order('entry_date', { ascending: false }).order('created_at', { ascending: false }).limit(500)) as FlowCutEntry[];
}
export async function removeCut(id: string): Promise<void> { must(await supabase.from('flow_cut_entries').delete().eq('id', id).select('id')); }
