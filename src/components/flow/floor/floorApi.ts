// The floor screens' only door to the database (migration
// 20261208140000_flow_floor). A floor login is not staff, so it reads no
// table: flow_floor_load() hands one person everything their screens show,
// and each action (cut, QC receipt, stock lot, stuck) is one function that
// checks the rules again on the server and answers with the fresh picture.
// There is nothing here that edits or deletes — owner, 8 Dec 2026.
import { supabase } from '../../../lib/supabase';
import type { FlowKind, FlowPerson, FlowPipelineStatus, FlowStepStatus, FloorKind } from '../../../types/flow';

export interface FloorWho { id: string; name: string; kind: FloorKind }
export interface FloorStep {
  id: string; kind: FlowKind; title: string; status: FlowStepStatus; due_date: string | null; notes: string | null;
  qty_planned: number | null; qty_done: number; unit: string | null; components: string[]; people: FlowPerson[];
  stuck: { reason: string | null; note: string | null; by: string | null; at: string } | null;
}
export interface FloorFile { id: string; step_id: string | null; name: string; path: string; type: string | null; size: number | null }
interface Entry {
  id: string; step_id: string; size: string | null; qty: number; entry_date: string; note: string | null; entered_by: string | null; created_at: string;
  /** The key of the save that wrote this row (null for rows entered on the pipeline screen). */
  client_key: string | null;
}
export interface FloorCut extends Entry { component: string | null }
export interface FloorQc extends Entry { component: string; giver: string | null }
export type FloorLot = Entry;
export interface FloorPipe {
  id: string; flow_number: number; title: string; sku: string | null; pieces: number | null; sizes: string | null;
  status: FlowPipelineStatus; due_date: string | null; work_rank: number | null; updated_at: string;
  steps: FloorStep[]; edges: { from_step: string; to_step: string }[]; files: FloorFile[];
  cuts: FloorCut[]; qc: FloorQc[]; stock: FloorLot[];
}
/** A tailor's cards for one piece on one stitching step. seq 1 = the job he is on; the rest are locked. */
export interface StitchJob { pipeline_id: string; step_id: string; who: string; who_key: string; component: string; planned: number | null; done: number; ready: boolean; seq: number }
/** A cutting step in the cutting master's queue. seq 1 = the one to cut now. */
export interface CutJob { pipeline_id: string; step_id: string; ready: boolean; started: boolean; seq: number }
export interface FloorData {
  person: FloorWho; today: string;
  /** Tailor: his own jobs. QC: every tailor's. Cutting: the queue. Ready stock: none. */
  jobs: StitchJob[]; queue: CutJob[];
  /** QC only: every tailor on the Flow people list. */
  tailors: string[];
  pipelines: FloorPipe[];
}
export interface Lot { size: string | null; qty: number }

type Raw = Omit<FloorData, 'jobs' | 'queue'> & { jobs: unknown[] };
const shape = (raw: unknown): FloorData => {
  const d = raw as Raw;
  const cutting = d.person.kind === 'cutting';
  return { ...d, jobs: cutting ? [] : (d.jobs as StitchJob[]), queue: cutting ? (d.jobs as CutJob[]) : [] };
};
const must = <T,>(r: { data: T | null; error: unknown }): T => { if (r.error) throw r.error; return r.data as T; };

export const floorPeople = async (): Promise<FloorWho[]> => must(await supabase.rpc('flow_floor_people')) as FloorWho[];
export const floorLoad = async (person: string): Promise<FloorData> => shape(must(await supabase.rpc('flow_floor_load', { p_person: person })));
/** A key for one save. The form makes it once when it opens and sends it with every try, so a save that reached the
 *  server while the phone said "not saved" is not written a second time (the server ignores a key it already has). */
export function newKey(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map(x => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
export const floorCut = async (person: string, step: string, component: string | null, lots: Lot[], date: string, key: string, note = ''): Promise<FloorData> =>
  shape(must(await supabase.rpc('flow_floor_cut', { p_person: person, p_step: step, p_component: component, p_lots: lots, p_date: date, p_key: key, p_note: note })));
export const floorQc = async (person: string, step: string, giver: string, components: string[], lots: Lot[], date: string, key: string, note = ''): Promise<FloorData> =>
  shape(must(await supabase.rpc('flow_floor_qc', { p_person: person, p_step: step, p_giver: giver, p_components: components, p_lots: lots, p_date: date, p_key: key, p_note: note })));
export const floorStock = async (person: string, step: string, lots: Lot[], date: string, key: string, note = ''): Promise<FloorData> =>
  shape(must(await supabase.rpc('flow_floor_stock', { p_person: person, p_step: step, p_lots: lots, p_date: date, p_key: key, p_note: note })));
export const floorStuck = async (person: string, step: string, reason: string, note = ''): Promise<FloorData> =>
  shape(must(await supabase.rpc('flow_floor_stuck', { p_person: person, p_step: step, p_reason: reason, p_note: note })));

/** A refusal from the server: its key ("over_card") and the numbers that go with it. null for any other error. */
export function floorRefusal(e: unknown): { key: string; d: Record<string, string | number | null> } | null {
  const msg = String((e as { message?: string } | null)?.message ?? '');
  if (!msg.startsWith('floor:')) return null;
  let d: Record<string, string | number | null> = {};
  try { d = JSON.parse(String((e as { details?: string } | null)?.details || '{}')); } catch { /* no numbers came with it */ }
  return { key: msg.slice(6), d };
}
