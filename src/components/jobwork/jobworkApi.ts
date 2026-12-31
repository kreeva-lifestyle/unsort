// Jobwork reads and writes. Lists read the jobwork_order_summary view
// (totals computed in SQL, paginated); writes go through the RPCs so every
// movement is checked and locked server-side. Every function returns the
// Supabase error for the caller to toast through friendlyError.
import { supabase } from '../../lib/supabase';
import type { JobworkSummary, JobworkMaterial, JobworkPayment, JobworkPaymentInsert, JobworkEntryKind, JobworkQtyUnit, JobworkSubcomponent } from '../../types/database';
import type { CostingComponent } from '../minis/costing/costingModel';
import { today, type EntryWithLines, type JobDetail, type JobActivityRow } from './jobworkModel';

export const SUMMARY_COLS = 'id, jw_number, vendor_id, vendor_name, vendor_phone, job_type, sku, component, costing_product_id, pieces, qty_unit, rate, job_date, expected_date, status, notes, close_reason, created_at, updated_at, pcs_ok, pcs_rejected, pcs_rework, pcs_remaining, out_count, last_entry_date, bill, paid, due, last_pay_date, po_id, po_number, is_urgent, urgent_reason, urgent_by, urgent_at';
const MATERIAL_COLS = 'id, order_id, name, unit, qty, per_piece, sort_order, removed, created_at, updated_at, po_item_id, po_receipt_id, po_tp_no';
const ENTRY_COLS = 'id, order_id, kind, entry_date, pcs_ok, pcs_rejected, pcs_rework, note, challan_no, subs, created_by, created_at, jobwork_entry_lines(material_id, qty)';
const PAY_COLS = 'id, order_id, pay_date, amount, mode, reference, note, created_by, created_at';

/** Two tabs. Open = still running, or closed with money still owed; it leaves Open only when nothing is owed. Completed = closed
 *  with nothing owed, or cancelled. A job closes itself once all received and paid: migration 20261016090000_jobwork_auto_close.
 *  An embroidery job closes once its pieces and sub-components are back, paid or not, and once closed it is Completed even with
 *  money shown due (owner, 31 Dec 2026: "Pay is not important for embroidery"): 20261231100000_jobwork_embroidery_autoclose_no_pay. */
export type JobTab = 'open' | 'completed';
const TAB_OR: Record<JobTab, string> = {
  open: 'status.eq.open,and(status.eq.closed,due.gt.0,job_type.not.ilike.*embroid*)',
  completed: 'status.eq.cancelled,and(status.eq.closed,due.lte.0),and(status.eq.closed,job_type.ilike.*embroid*)',
};
/** 'completed' is the Completed tab; the rest are slices of the Open tab. */
export type JobFilter = 'open' | 'overdue' | 'unpaid' | 'urgent' | 'completed';
export const tabOf = (f: JobFilter): JobTab => (f === 'completed' ? 'completed' : 'open');
export const FILTERS: { id: JobFilter; label: string }[] = [
  { id: 'open', label: 'All open' }, { id: 'overdue', label: 'Overdue' }, { id: 'unpaid', label: 'To pay' }, { id: 'urgent', label: 'Urgent' },
];

type Narrow = { search: string; vendor?: string | null; jobType?: string | null };
// One builder type for the list and the head-only tab counts, so both share
// the search + one-jobworker filter below.
const summaryQuery = (columns: string, head = false) =>
  supabase.from('jobwork_order_summary').select(columns, { count: 'exact', head });
type SummaryQuery = ReturnType<typeof summaryQuery>;
function narrow(q: SummaryQuery, o: Narrow): SummaryQuery {
  // Exactly one jobworker (a tap on the summary's bar) — not a text match; one type of job.
  if (o.vendor) q = q.eq('vendor_name', o.vendor);
  if (o.jobType) q = q.ilike('job_type', o.jobType.replace(/[\\%_]/g, '\\$&')); // one type, any letter case
  const s = o.search.trim().replace(/[%_,()]/g, ' ').trim();
  if (s) {
    const like = `%${s}%`;
    const num = /^#?\d+$/.test(s) ? `,jw_number.eq.${s.replace('#', '')}` : '';
    q = q.or(`sku.ilike.${like},vendor_name.ilike.${like},job_type.ilike.${like}${num}`);
  }
  return q;
}

export async function tabCounts(o: Narrow): Promise<{ counts: Record<JobTab, number> | null; error: unknown }> {
  const head = (t: JobTab) => narrow(summaryQuery('id', true), o).or(TAB_OR[t]);
  const [a, b] = await Promise.all([head('open'), head('completed')]);
  const error = a.error || b.error;
  return { counts: error ? null : { open: a.count ?? 0, completed: b.count ?? 0 }, error };
}

export async function listJobs(opts: Narrow & { filter: JobFilter; page: number; perPage: number }) {
  let q = narrow(summaryQuery(SUMMARY_COLS), opts);
  q = q.or(TAB_OR[tabOf(opts.filter)]);
  if (opts.filter === 'overdue') q = q.eq('status', 'open').lt('expected_date', today()).gt('pcs_remaining', 0);
  if (opts.filter === 'unpaid') q = q.gt('due', 0);
  if (opts.filter === 'urgent') q = q.eq('is_urgent', true);
  const from = opts.page * opts.perPage;
  const { data, error, count } = await q.order('is_urgent', { ascending: false }).order('created_at', { ascending: false }).order('id').range(from, from + opts.perPage - 1);
  return { rows: (data ?? []) as unknown as JobworkSummary[], count: count ?? 0, error };
}

export async function loadJob(id: string): Promise<{ detail: JobDetail | null; error: unknown }> {
  const [j, m, e, p, s] = await Promise.all([
    supabase.from('jobwork_order_summary').select(SUMMARY_COLS).eq('id', id).maybeSingle(),
    supabase.from('jobwork_materials').select(MATERIAL_COLS).eq('order_id', id).order('sort_order'),
    supabase.from('jobwork_entries').select(ENTRY_COLS).eq('order_id', id).order('entry_date').order('created_at'),
    supabase.from('jobwork_payments').select(PAY_COLS).eq('order_id', id).order('pay_date').order('created_at'),
    supabase.from('jobwork_orders').select('subcomponents').eq('id', id).maybeSingle(),
  ]);
  const error = j.error || m.error || e.error || p.error || s.error;
  if (error || !j.data) return { detail: null, error: error ?? new Error('Job not found') };
  return {
    detail: {
      job: j.data as unknown as JobworkSummary,
      materials: (m.data ?? []) as JobworkMaterial[],
      entries: (e.data ?? []) as unknown as EntryWithLines[],
      payments: (p.data ?? []) as JobworkPayment[],
      subcomponents: ((s.data as { subcomponents?: JobworkSubcomponent[] } | null)?.subcomponents ?? []),
    },
    error: null,
  };
}
/** Who did what on a job (audit_log, newest first) and the names behind the
 *  movements' created_by ids — one small read each, after the job itself. */
export async function loadJobActivity(id: string, userIds: string[]): Promise<{ audit: JobActivityRow[]; names: Record<string, string>; error: unknown }> {
  const ids = [...new Set(userIds.filter(Boolean))];
  const [a, p] = await Promise.all([
    supabase.from('audit_log').select('id, action, details, user_email, created_at').eq('module', 'jobwork').eq('record_id', id).order('created_at', { ascending: false }).limit(100),
    ids.length ? supabase.from('profiles').select('id, full_name').in('id', ids) : Promise.resolve({ data: [] as { id: string; full_name: string | null }[], error: null }),
  ]);
  const names: Record<string, string> = {};
  for (const r of (p.data ?? []) as { id: string; full_name: string | null }[]) names[r.id] = r.full_name?.trim() || 'User';
  return { audit: (a.data ?? []) as JobActivityRow[], names, error: a.error || p.error };
}

/** Every job of one jobworker on the Open tab (open, or closed with money still due — not embroidery), with movements — the jobworker statement. */
export async function loadVendorOpen(vendorName: string): Promise<{ details: JobDetail[]; error: unknown }> {
  const { data, error } = await supabase.from('jobwork_order_summary').select('id')
    .eq('vendor_name', vendorName).or(TAB_OR.open).order('job_date').limit(100);
  if (error) return { details: [], error };
  const loaded = await Promise.all(((data ?? []) as { id: string }[]).map(r => loadJob(r.id)));
  const bad = loaded.find(r => r.error);
  return { details: loaded.map(r => r.detail).filter((d): d is JobDetail => !!d), error: bad?.error ?? null };
}

export interface VendorPending { vendor: string; jobs: number; pending: number; pendingM: number; overdue: number; due: number }
/** Jobworkers with open jobs, most pending first (Share pending). Pieces and
 *  meters are summed apart — a total across both would mean nothing. */
export async function openByVendor(): Promise<{ rows: VendorPending[]; error: unknown }> {
  const { data, error } = await supabase.from('jobwork_order_summary')
    .select('vendor_name, status, pcs_remaining, qty_unit, expected_date, due').or(TAB_OR.open).limit(2000);
  if (error) return { rows: [], error };
  const by = new Map<string, VendorPending>(), t = today();
  for (const r of /* a closed job still owing counts in the due, not in pieces pending */ (data ?? []) as { vendor_name: string; status: string; pcs_remaining: number; qty_unit: string; expected_date: string | null; due: number }[]) {
    const v = by.get(r.vendor_name) ?? { vendor: r.vendor_name, jobs: 0, pending: 0, pendingM: 0, overdue: 0, due: 0 };
    v.jobs += 1; v.due += Number(r.due) || 0;
    const left = r.status === 'open' ? Number(r.pcs_remaining) || 0 : 0;
    if (r.qty_unit === 'm') v.pendingM += left; else v.pending += left;
    if (r.expected_date && r.expected_date < t && left > 0) v.overdue += 1;
    by.set(r.vendor_name, v);
  }
  return { rows: [...by.values()].sort((a, b) => b.pending - a.pending || b.pendingM - a.pendingM || a.vendor.localeCompare(b.vendor)), error: null };
}

/** `qty`: the quantity given on this row (a TP's meters), as typed. `per_piece`: the usage a costing sheet supplied (not typed).
 *  `po_item_id` / `send_qty`: a fabric line of a job started from a PO, and how much of it goes to the jobworker with the job. */
export interface MaterialDraft { id?: string; name: string; unit: string; per_piece: string; qty?: string; po_item_id?: string | null; send_qty?: string; link?: MaterialLink }
/** A new row picked from "Fabric POs": its PO line, and the receipt + TP number when it is one TP; `label` says where it came from. */
export interface MaterialLink { item: string; receipt?: string; tp?: number; label: string }
export interface JobDraft {
  vendor_id: string | null; vendor_name: string; vendor_phone: string;
  job_type: string; sku: string; component: string; costing_product_id: string | null;
  pieces: string; qty_unit: JobworkQtyUnit; rate: string; job_date: string; expected_date: string; notes: string;
  /** Embroidery sub-components as typed (sent as [] for any other job). */ subcomponents: { name: string; unit: string; qty: string; price?: string; note?: string }[];
}

export async function saveJob(id: string | null, d: JobDraft, materials: MaterialDraft[]) {
  const num = (s: string) => (s.trim() === '' ? null : Number(s));
  const { data, error } = await supabase.rpc('save_jobwork_order', {
    p_id: id,
    p_order: { ...d, pieces: num(d.pieces), rate: num(d.rate) ?? 0, expected_date: d.expected_date || null, job_date: d.job_date || null },
    p_materials: materials.map(m => ({ id: m.id ?? null, name: m.name, unit: m.unit, per_piece: num(m.per_piece), qty: num(m.qty ?? ''), ...(m.link && !m.id ? { po_item_id: m.link.item, po_receipt_id: m.link.receipt ?? null, po_tp_no: m.link.tp ?? null } : {}) })),
  });
  return { id: (data as string | null) ?? null, error };
}

export async function addEntry(orderId: string, kind: JobworkEntryKind, e: {
  date: string; ok: number; rejected: number; rework: number; note: string; lines: { material_id: string; qty: number }[]; challan?: string;
  /** Receive on an embroidery job: what came back of each sub-component. */ subs?: { name: string; qty: number }[];
}) {
  const { error } = await supabase.rpc('add_jobwork_entry', {
    p_order_id: orderId, p_kind: kind, p_date: e.date || null, p_pcs_ok: e.ok, p_pcs_rejected: e.rejected,
    p_pcs_rework: e.rework, p_note: e.note, p_lines: e.lines.filter(l => l.qty > 0), p_challan_no: e.challan?.trim() || null, p_subs: e.subs ?? [],
  });
  return { error };
}
export const deleteEntry = (id: string) => supabase.from('jobwork_entries').delete().eq('id', id);
/** One payment, saved once (owner, 21 Dec 2026): `key` is made when the Pay box opens, so a Save sent twice adds one
 *  payment; `seenPaid` is what the box showed as paid, so a payment someone made meanwhile is seen before paying again. */
export async function addPayment(p: JobworkPaymentInsert, key: string, seenPaid: number) {
  const { data, error } = await supabase.rpc('add_jobwork_payment', {
    p_order_id: p.order_id, p_amount: p.amount, p_pay_date: p.pay_date ?? null, p_mode: p.mode,
    p_reference: p.reference ?? null, p_note: p.note ?? null, p_key: key, p_seen_paid: seenPaid,
  });
  return { already: !!(data as { already?: boolean } | null)?.already, error };
}
export const deletePayment = (id: string) => supabase.from('jobwork_payments').delete().eq('id', id);
export const setStatus = (id: string, status: 'open' | 'closed' | 'cancelled', reason = '') =>
  supabase.rpc('set_jobwork_status', { p_order_id: id, p_status: status, p_reason: reason });

export interface CostingRef { id: string; sku: string; image_url: string | null; components: CostingComponent[] }
/** The costing sheet for a SKU (newest first), for photo, components, rates and usage. */
export async function costingFor(sku: string): Promise<{ costing: CostingRef | null; error: unknown }> {
  const s = sku.trim();
  if (!s) return { costing: null, error: null };
  const { data, error } = await supabase.from('costing_products').select('id, sku, image_url, components')
    .ilike('sku', s.replace(/[%_]/g, '\\$&')).order('created_at', { ascending: false }).limit(1);
  return { costing: ((data ?? [])[0] as CostingRef | undefined) ?? null, error };
}

export async function costingImage(id: string | null): Promise<{ url: string | null; error: unknown }> {
  if (!id) return { url: null, error: null };
  const { data, error } = await supabase.from('costing_products').select('image_url').eq('id', id).maybeSingle();
  return { url: (data as { image_url: string | null } | null)?.image_url ?? null, error };
}

export interface RecentJobworker { id: string | null; name: string; phone: string }
/** The last jobworkers given work, newest first, typed names resolved to the vendor master (recent_jobworkers) — the New job form's chips. */
export async function recentJobworkers(limit = 5): Promise<{ list: RecentJobworker[]; error: unknown }> {
  const { data, error } = await supabase.rpc('recent_jobworkers', { p_limit: limit });
  const rows = (data as { vendor_id: string | null; vendor_name: string; vendor_phone: string | null }[] | null) ?? [];
  return { list: rows.map(r => ({ id: r.vendor_id, name: r.vendor_name, phone: r.vendor_phone ?? '' })), error };
}

/** The type of the newest job given to this jobworker ('' when none) — fills "Type of job" on a pick.
 *  Jobs saved with the name typed (no vendor link) count when the linked ones find nothing: the chips
 *  resolve such a name to its master entry. */
export async function lastJobType(v: { id: string | null; name: string }): Promise<{ type: string; error: unknown }> {
  const name = v.name.trim().replace(/[%_]/g, '\\$&');
  const typed = () => supabase.from('jobwork_orders').select('job_type').is('vendor_id', null).ilike('vendor_name', name).order('created_at', { ascending: false }).limit(1);
  let r = v.id ? await supabase.from('jobwork_orders').select('job_type').eq('vendor_id', v.id).order('created_at', { ascending: false }).limit(1) : await typed();
  if (!r.error && (r.data ?? []).length === 0 && v.id && name) r = await typed();
  return { type: String((r.data as { job_type: string }[] | null)?.[0]?.job_type ?? '').trim(), error: r.error };
}
