// Jobwork types (jobwork_orders, jobwork_materials, jobwork_entries,
// jobwork_entry_lines, jobwork_payments, jobwork_order_summary view).
// Re-exported from database.ts — import from either.
// Writes go through the RPCs save_jobwork_order / add_jobwork_entry /
// set_jobwork_status; payments are a plain RLS-gated insert.

// --- jobwork_orders (23 cols) ---
import type { Urgent } from './urgency';
export type JobworkStatus = 'open' | 'closed' | 'cancelled';
/** What a job is counted in: whole pieces, or meters (up to 2 decimals). */
export type JobworkQtyUnit = 'pcs' | 'm';
export const JOBWORK_STATUSES: JobworkStatus[] = ['open', 'closed', 'cancelled'];

export interface JobworkOrder extends Urgent {
  id: string;
  jw_number: number;
  /** po_vendors row — jobworkers share the Purchase Orders vendor master. */
  vendor_id: string | null;
  vendor_name: string;
  vendor_phone: string | null;
  job_type: string;
  sku: string;
  component: string | null;
  costing_product_id: string | null;
  /** Quantity given, in qty_unit (whole when 'pcs'). */
  pieces: number;
  qty_unit: JobworkQtyUnit;
  /** Agreed rate per piece / per meter; bill = quantity received OK × rate. */
  rate: number;
  job_date: string;
  expected_date: string | null;
  status: JobworkStatus;
  notes: string | null;
  close_reason: string | null;
  closed_at: string | null;
  closed_by: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  /** The fabric PO the job was started from ("Start jobwork" on a PO), else null. */
  po_id: string | null;
  /** Embroidery: the parts worked on (empty for other jobs). Saved by save_jobwork_order. */
  subcomponents: JobworkSubcomponent[];
}
/** One embroidery sub-component: Kali 96 Pcs @ ₹4, Border 40 Meter; `price` is rupees per unit (compulsory from 17 Dec 2026 — older rows
 *  have none); `note` (16 Dec 2026, ≤ 120 letters) is absent when none was typed. */
export interface JobworkSubcomponent { name: string; unit: 'Pcs' | 'Meter' | 'Head'; qty: number; price?: number; note?: string }

// --- jobwork_order_summary (view: order + totals) ---
export interface JobworkSummary extends Pick<JobworkOrder,
  'id' | 'jw_number' | 'vendor_id' | 'vendor_name' | 'vendor_phone' | 'job_type' | 'sku' | 'component' |
  'costing_product_id' | 'pieces' | 'qty_unit' | 'rate' | 'job_date' | 'expected_date' | 'status' | 'notes' | 'close_reason' |
  'created_at' | 'updated_at' | 'po_id' | 'is_urgent' | 'urgent_reason' | 'urgent_by' | 'urgent_at'> {
  /** The source PO's number (joined), null when the job was not started from a PO. */
  po_number: number | null;
  pcs_ok: number;
  pcs_rejected: number;
  pcs_rework: number;
  /** pieces − OK − rejected + sent back for rework (never below 0). */
  pcs_remaining: number;
  out_count: number;
  last_entry_date: string | null;
  bill: number;
  paid: number;
  due: number;
  last_pay_date: string | null;
}

// --- jobwork_materials (11 cols) ---
export interface JobworkMaterial {
  id: string;
  order_id: string;
  name: string;
  unit: string;
  /** The quantity to give on this row, in its unit — one row for each TP / lot (owner, 4 Dec 2026). Null = not said. */
  qty: number | null;
  /** Usage per finished piece, when a costing sheet supplied it (no longer typed) — lets the balance say what should be left. */
  per_piece: number | null;
  sort_order: number;
  /** Taken off the job (soft) — kept so history never loses its name. */
  removed: boolean;
  /** The PO line this fabric came from (a job started from a PO, or picked from "Fabric POs"), else null. */
  po_item_id: string | null;
  /** One TP of a PO receipt: the receipt and the TP's number in it (16 Dec 2026), else null. */
  po_receipt_id?: string | null;
  po_tp_no?: number | null;
  created_at: string;
  updated_at: string;
}

// --- jobwork_entries (11 cols) ---
export type JobworkEntryKind = 'out' | 'in';
export interface JobworkEntry {
  id: string;
  order_id: string;
  kind: JobworkEntryKind;
  entry_date: string;
  pcs_ok: number;
  pcs_rejected: number;
  /** OUT only: rejected pieces sent back to be repaired. */
  pcs_rework: number;
  note: string | null;
  /** The jobworker's challan / invoice number on a receipt (16 Dec 2026), else null. */
  challan_no: string | null;
  /** On a receipt of an embroidery job: what came back of each sub-component (18 Dec 2026); [] otherwise. */
  subs?: JobworkEntrySub[];
  created_by: string | null;
  created_at: string;
}
/** One sub-component on a receipt, named and counted as on the job. */
export interface JobworkEntrySub { name: string; unit: string; qty: number }

// --- jobwork_entry_lines (5 cols) ---
export interface JobworkEntryLine {
  id: string;
  entry_id: string;
  material_id: string;
  qty: number;
  created_at: string;
}

// --- jobwork_payments (9 cols) ---
export type JobworkPayMode = 'cash' | 'bank' | 'upi' | 'cheque' | 'other';
export const JOBWORK_PAY_MODES: JobworkPayMode[] = ['cash', 'bank', 'upi', 'cheque', 'other'];
export interface JobworkPayment {
  id: string;
  order_id: string;
  pay_date: string;
  amount: number;
  mode: JobworkPayMode;
  reference: string | null;
  note: string | null;
  created_by: string | null;
  created_at: string;
}
export type JobworkPaymentInsert = {
  order_id: string;
  pay_date?: string;
  amount: number;
  mode: JobworkPayMode;
  reference?: string | null;
  note?: string | null;
};

// --- jobwork_drafts (6 cols): a New job form saved half-filled ---
// Its own table so a draft never counts as a job anywhere; quantities are
// kept as typed (text). Migration 20261019101535_jobwork_drafts.
export interface JobworkDraftForm {
  vendor_id: string | null; vendor_name: string; vendor_phone: string;
  job_type: string; sku: string; component: string; costing_product_id: string | null;
  pieces: string; qty_unit: JobworkQtyUnit; rate: string; job_date: string; expected_date: string; notes: string;
  materials: { name: string; unit: string; per_piece: string; qty?: string; link?: { item: string; receipt?: string; tp?: number; label: string } }[];
  /** Embroidery sub-components as typed (older drafts have none). */
  subcomponents?: { name: string; unit: string; qty: string; price?: string; note?: string }[];
}
export interface JobworkDraft {
  id: string;
  form: JobworkDraftForm;
  created_by: string | null;
  created_at: string;
  updated_by: string | null;
  updated_at: string;
}
