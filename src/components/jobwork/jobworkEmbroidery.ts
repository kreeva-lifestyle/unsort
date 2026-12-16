// Embroidery jobs (owner, 16 Dec 2026): "If user selects Embroidery than show
// fields like Sub component. Just like material given … show recent PO's of
// fabric in table form only for that SKU … make subcomponent smarter on next
// JO raise for that SKU. help user to enter less." The sub-components are a
// list on the job (name, Pcs or Meter, a number), saved with it by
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
export const SUB_UNITS = ['Pcs', 'Meter'] as const;
export const blankSub = (unit = 'Pcs'): SubDraft => ({ name: '', unit, qty: '' });

/** The rows worth saving: a row with neither name nor number is left out. */
export const subsToSave = (rows: SubDraft[]): SubDraft[] => rows.filter(r => r.name.trim() || r.qty.trim());

/** Why the sub-components cannot be saved ('' = fine). The server checks the same. */
export function subsError(rows: SubDraft[]): string {
  for (const r of subsToSave(rows)) {
    const name = r.name.trim(), q = Number(r.qty);
    if (!name) return 'Every sub-component needs a name';
    if (!r.qty.trim() || !Number.isFinite(q) || q <= 0) return `Sub-component ${name}: enter a number above 0`;
    if (r.unit === 'Pcs' && !Number.isInteger(q)) return `Sub-component ${name} is in pieces — a whole number`;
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
      return { name: r.name, unit: r.unit, qty: String(r.unit === 'Pcs' ? Math.ceil(q) : Math.ceil(q * 100) / 100) };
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

export interface FabricLine { po_item_id: string; po_number: number; po_date: string | null; status: string; vendor_name: string; item_name: string; fabric_code: string | null; component: string | null; unit: string | null; quantity: number; received_qty: number }

const readLines = async (sku: string): Promise<FabricLine[] | null> => {
  const { data, error } = await supabase.rpc('jw_sku_fabric_lines', { p_sku: sku });
  if (error) { logSwallowed('jobwork: fabric POs of a design', error); return null; }
  return ((data as FabricLine[] | null) ?? []).map(l => ({ ...l, quantity: Number(l.quantity), received_qty: Number(l.received_qty) }));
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
