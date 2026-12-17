// Embroidery jobs (owner, 16 Dec 2026): "If user selects Embroidery than show
// fields like Sub component. Just like material given … show recent PO's of
// fabric in table form only for that SKU … make subcomponent smarter on next
// JO raise for that SKU. help user to enter less." The sub-components are a
// list on the job (name, Pcs, Meter or Head, a number), saved with it by
// save_jobwork_order. Two look-ups help fill the form: the design's newest
// fabric PO lines (jw_sku_fabric_lines) and what earlier embroidery jobs
// listed (jw_embroidery_memory). Both are aids: when one fails it is logged
// and the form works as before.
import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { logSwallowed } from '../../lib/errorLogger';
import type { JobDraft } from './jobworkApi';
import type { JobworkQtyUnit, JobworkSubcomponent } from '../../types/database';

export type SubDraft = JobDraft['subcomponents'][number];
export const SUB_UNITS = ['Pcs', 'Meter', 'Head'] as const;
/** Counted units take whole numbers; Meter takes up to 2 decimals. Head added 16 Dec 2026 (owner). */
export const subWhole = (u: string) => u === 'Pcs' || u === 'Head';
export const blankSub = (unit = 'Pcs'): SubDraft => ({ name: '', unit, qty: '', note: '' });
export const SUB_NOTE_MAX = 120;

/** The rows worth saving: a row with neither name nor number is left out. */
export const subsToSave = (rows: SubDraft[]): SubDraft[] => rows.filter(r => r.name.trim() || r.qty.trim() || r.note?.trim());

/** Why the sub-components cannot be saved ('' = fine). The server checks the same. */
export function subsError(rows: SubDraft[]): string {
  for (const r of subsToSave(rows)) {
    const name = r.name.trim(), q = Number(r.qty);
    if (!name) return 'Every sub-component needs a name';
    if ((r.note ?? '').trim().length > SUB_NOTE_MAX) return `The note on ${name} is too long — ${SUB_NOTE_MAX} letters at most`;
    if (!r.qty.trim() || !Number.isFinite(q) || q <= 0) return `Sub-component ${name}: enter a number above 0`;
    if (subWhole(r.unit) && !Number.isInteger(q)) return `Sub-component ${name} is in ${r.unit === 'Head' ? 'heads' : 'pieces'} — a whole number`;
    if (Math.round(q * 100) / 100 !== q) return `Sub-component ${name}: at most 2 decimals`;
  }
  return '';
}

export interface LastEmbroidery { jw_number: number; job_date: string; pieces: number; qty_unit: JobworkQtyUnit; vendor_name: string; component: string | null; rows: JobworkSubcomponent[] }
export interface Memory { last: LastEmbroidery | null; names: string[] }

/** Last time's rows for this job: scaled to the pieces typed now when both jobs count the same unit (pieces stay whole,
 *  rounded up), else as they were. `scaled` says which. */
export function fromLast(last: LastEmbroidery, pieces: string, unit: JobworkQtyUnit): { rows: SubDraft[]; scaled: boolean } {
  const now = Number(pieces), then = Number(last.pieces);
  const scale = now > 0 && then > 0 && unit === last.qty_unit && now !== then ? now / then : 1;
  return {
    scaled: scale !== 1,
    rows: last.rows.map(r => {
      const q = Math.round(Number(r.qty) * scale * 1e6) / 1e6;
      return { name: r.name, unit: r.unit, qty: String(subWhole(r.unit) ? Math.ceil(q) : Math.ceil(q * 100) / 100), note: r.note ?? '' };
    }),
  };
}

/** One read per design while the form is open (after a pause in the typing). */
function useLookup<T>(sku: string, on: boolean, read: (sku: string) => Promise<T | null>): T | null {
  const key = on ? sku.trim().toUpperCase() : '';
  const [got, setGot] = useState<{ key: string; v: T } | null>(null);
  useEffect(() => {
    if (key.length < 3) return;
    let alive = true;
    const t = window.setTimeout(() => { void read(key).then(v => { if (alive && v) setGot({ key, v }); }); }, 400);
    return () => { alive = false; window.clearTimeout(t); };
  }, [key, read]);
  return got && got.key === key ? got.v : null;
}

/** One TP of a PO receipt; `jw` = the open job that already lists it. */
export interface FabricTp { receipt_id: string; receipt_date: string | null; tp_no: number; qty: number; jw: number | null }
export interface FabricLine { po_item_id: string; po_number: number; po_date: string | null; status: string; vendor_name: string; item_name: string; fabric_code: string | null; component: string | null; unit: string | null; quantity: number; received_qty: number;
  /** The TPs its receipts were entered in (16 Dec 2026), oldest receipt first; [] = received as one lot. */
  tps: FabricTp[];
  /** Open jobs that took the whole line (no TP). */
  jobs: number[];
  /** What arrived without TPs and no open job lists yet (a challan receipt, or a line received as one lot). */
  rest: number }
type TpRow = { po_item_id: string; receipt_id: string | null; receipt_date: string | null; tp_no: number; qty: number; jw_number: number | null };

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const readLines = async (sku: string): Promise<FabricLine[] | null> => {
  const [l, t] = await Promise.all([supabase.rpc('jw_sku_fabric_lines', { p_sku: sku }), supabase.rpc('jw_sku_fabric_tps', { p_sku: sku })]);
  if (l.error) { logSwallowed('jobwork: fabric POs of a design', l.error); return null; }
  // The TPs are an extra: without them every line is offered as one lot.
  if (t.error) logSwallowed('jobwork: TPs of a design', t.error);
  const tps = ((t.data as TpRow[] | null) ?? []);
  return ((l.data as Omit<FabricLine, 'tps' | 'jobs' | 'rest'>[] | null) ?? []).map(x => {
    const received = Number(x.received_qty);
    const lots: FabricTp[] = tps.filter(r => r.po_item_id === x.po_item_id && r.receipt_id && r.tp_no > 0).map(r => ({ receipt_id: r.receipt_id as string, receipt_date: r.receipt_date, tp_no: r.tp_no, qty: Number(r.qty), jw: r.jw_number }));
    const whole = tps.filter(r => r.po_item_id === x.po_item_id && r.tp_no === 0 && r.jw_number);
    // A job that took fabric without naming a TP ("Start jobwork", or a lot with no TPs) uses the part that arrived
    // without TPs first; anything beyond that must have come out of the TPs, so that many TPs (oldest first) count as taken.
    const loose = Math.max(0, r3(received - lots.reduce((t, p) => t + p.qty, 0)));
    let over = r3(whole.reduce((t, r) => t + Number(r.qty), 0) - loose);
    for (const p of lots) { if (over <= 0) break; if (!p.jw) { p.jw = whole[0].jw_number; over = r3(over - p.qty); } }
    const rest = Math.max(0, r3(loose - whole.reduce((t, r) => t + Number(r.qty), 0)));
    return { ...x, quantity: Number(x.quantity), received_qty: received, tps: lots, rest, jobs: [...new Set(whole.map(r => r.jw_number as number))] };
  });
};
const readMemory = async (sku: string): Promise<Memory | null> => {
  const { data, error } = await supabase.rpc('jw_embroidery_memory', { p_sku: sku });
  if (error) { logSwallowed('jobwork: earlier embroidery sub-components', error); return null; }
  const m = (data ?? {}) as Partial<Memory>;
  return { last: m.last ?? null, names: m.names ?? [] };
};

/** The design's newest fabric PO lines; null while typing or loading. */
export const useFabricLines = (sku: string, on: boolean) => useLookup(sku, on, readLines);
/** What earlier embroidery jobs listed; null while typing or loading. */
export const useEmbroideryMemory = (sku: string, on: boolean) => useLookup(sku, on, readMemory);

/** The job as it is saved: sub-components only on an embroidery job, blank rows left out — or why it cannot be saved. */
export function forSave(d: JobDraft, embroidery: boolean): { d: JobDraft; error: string } {
  const error = embroidery ? subsError(d.subcomponents) : '';
  return { d: { ...d, subcomponents: embroidery ? subsToSave(d.subcomponents) : [] }, error };
}
