// Jobwork maths and labels — pure functions shared by the screens and the
// share image. Pieces: ordered − OK − rejected + sent back for rework =
// still with the jobworker. Material: a job lists what is given, one row for
// each TP / lot with its quantity; sent − returned − used = what the
// jobworker should still hold. "Used" is OK pcs × usage/pc when a costing
// sheet gave a usage (negative hold = used more than planned); a row that
// only says its quantity is used up in step with the job (half the pieces
// back OK = half of what they kept is used).
import type { JobworkSummary, JobworkMaterial, JobworkEntry, JobworkPayment, JobworkQtyUnit, JobworkSubcomponent } from '../../types/database';
import { fileDate } from '../../lib/exportName';

export const JOB_TYPES = ['Embroidery', 'Handwork', 'Printing', 'Dyeing', 'Washing', 'Stitching', 'Cutwork', 'Finishing'];
export const MATERIAL_UNITS = ['Meter', 'Pcs', 'Yard', 'Kg', 'Gram', 'Set'];
export const PAY_MODE_LABELS: Record<string, string> = { cash: 'Cash', bank: 'Bank', upi: 'UPI', cheque: 'Cheque', other: 'Other' };

export type EntryWithLines = JobworkEntry & { jobwork_entry_lines: { material_id: string; qty: number }[] };
export interface JobDetail {
  job: JobworkSummary;
  materials: JobworkMaterial[];
  entries: EntryWithLines[];
  payments: JobworkPayment[];
  /** Embroidery sub-components (empty for other jobs). */
  subcomponents: JobworkSubcomponent[];
}
/** An embroidery job lists sub-components (owner, 16 Dec 2026). */
export const isEmbroidery = (type: string | null | undefined): boolean => /embroid/i.test(type ?? '');

export const today = () => fileDate();
export const n = (v: unknown): number => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
/** 2.5 → "2.5", 3 → "3", 2.3333 → "2.33" */
export const qty = (v: number): string => String(Math.round(n(v) * 100) / 100);
/** A job is counted in pieces (whole) or meters (2 decimals). */
export const QTY_UNITS: { id: JobworkQtyUnit; label: string }[] = [{ id: 'pcs', label: 'Pieces' }, { id: 'm', label: 'Meters' }];
/** A job quantity with its unit: "12 pcs", "8.8 m". */
export const qu = (v: number, unit?: JobworkQtyUnit): string => `${qty(v)} ${unit === 'm' ? 'm' : 'pcs'}`;
/** Per-unit suffix for rates and usage: "pc" / "m". */
export const per = (unit?: JobworkQtyUnit): string => (unit === 'm' ? 'm' : 'pc');
/** Pending pieces and meters kept apart: "12 pcs · 5.05 m" (zeros left out). */
export const mixedQty = (pcs: number, m: number): string =>
  [pcs ? qu(pcs, 'pcs') : '', m ? qu(m, 'm') : ''].filter(Boolean).join(' · ') || '0 pcs';
/** "Pieces" / "Meters" (form labels). */
export const unitLabel = (unit?: JobworkQtyUnit): string => (unit === 'm' ? 'Meters' : 'Pieces');
/** Typed quantity is valid for the unit: whole pieces, or meters with ≤ 2 decimals. */
export const validQty = (s: string, unit?: JobworkQtyUnit): boolean =>
  (unit === 'm' ? /^\d+(\.\d{1,2})?$/ : /^\d+$/).test(s.trim());
export const inr = (v: unknown): string => {
  const x = n(v);
  return (x < 0 ? '−₹' : '₹') + Math.abs(x).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
};
export const fmtDate = (d: string | null | undefined): string =>
  d ? new Date(d + (d.length <= 10 ? 'T00:00:00' : '')).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
export const shortDate = (d: string | null | undefined): string =>
  d ? new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }) : '—';
export { fmtWhen, initials } from '../../lib/humanize';

/** One audit row on a job (audit_log, module 'jobwork'): the actor's name
 *  and the real time are stamped by the database, never by the client. */
export interface JobActivityRow { id: string; action: string; details: string | null; user_email: string | null; created_at: string | null }

export const isOverdue = (j: Pick<JobworkSummary, 'status' | 'expected_date' | 'pcs_remaining'>): boolean =>
  j.status === 'open' && !!j.expected_date && j.expected_date < today() && j.pcs_remaining > 0;

/** Where the work stands, in the words used on the floor. */
export type WorkStateInput = Pick<JobworkSummary, 'status' | 'expected_date' | 'pcs_remaining' | 'pcs_ok' | 'pcs_rejected' | 'out_count'>;
export function workState(j: WorkStateInput): { label: string; tone: 'gr' | 'yl' | 're' | 'bl' | 'tx3' } {
  if (j.status === 'cancelled') return { label: 'Cancelled', tone: 'tx3' };
  if (j.status === 'closed') return { label: j.pcs_remaining > 0 ? 'Closed short' : 'Completed', tone: 'tx3' };
  if (isOverdue(j)) return { label: 'Overdue', tone: 're' };
  if (j.pcs_remaining === 0) return { label: 'All received', tone: 'gr' };
  if (j.pcs_ok + j.pcs_rejected > 0) return { label: 'Part received', tone: 'yl' };
  if (j.out_count > 0) return { label: 'With jobworker', tone: 'bl' };
  return { label: 'Not sent yet', tone: 'tx3' };
}

export function payState(j: Pick<JobworkSummary, 'bill' | 'paid' | 'due'>): { label: string; tone: 'gr' | 'yl' | 're' | 'bl' | 'tx3' } {
  const bill = n(j.bill), paid = n(j.paid), due = n(j.due);
  if (bill === 0 && paid === 0) return { label: 'Nothing billed', tone: 'tx3' };
  if (due < 0) return { label: `Advance ${inr(-due)}`, tone: 'bl' };
  if (paid === 0) return { label: 'Unpaid', tone: 're' };
  if (due > 0) return { label: 'Part paid', tone: 'yl' };
  return { label: 'Paid', tone: 'gr' };
}

export interface MaterialBalance {
  m: JobworkMaterial;
  sent: number;
  returned: number;
  /** OK pcs × usage per piece; for a row with only a quantity, the OK share of the job taken of what they kept;
   *  null when neither is known. */
  used: number | null;
  /** What the jobworker should still hold (sent − returned − used). */
  held: number;
}

/** `pieces`: the job's quantity — a row that only says what was given is used up in step with it. */
export function materialBalances(d: Pick<JobDetail, 'materials' | 'entries'>, pcsOk: number, pieces = 0): MaterialBalance[] {
  const sent = new Map<string, number>(), back = new Map<string, number>();
  for (const e of d.entries) for (const l of e.jobwork_entry_lines) {
    const map = e.kind === 'out' ? sent : back;
    map.set(l.material_id, (map.get(l.material_id) ?? 0) + n(l.qty));
  }
  return d.materials
    .filter(m => !m.removed || sent.has(m.id) || back.has(m.id))
    .map(m => {
      const s = sent.get(m.id) ?? 0, r = back.get(m.id) ?? 0;
      const used = m.per_piece != null ? n(m.per_piece) * pcsOk : m.qty != null && pieces > 0 ? (s - r) * Math.min(1, pcsOk / pieces) : null;
      return { m, sent: s, returned: r, used, held: s - r - (used ?? 0) };
    });
}

/** Rejected pieces we hold that can still go back for rework. */
export const rejectedHeld = (j: Pick<JobworkSummary, 'pcs_rejected' | 'pcs_rework'>) => Math.max(0, j.pcs_rejected - j.pcs_rework);
/** Material rows the job lists and has not sent in full (a costing row: pieces × usage) — what Send out still gives. */
export function leftToSend(d: Pick<JobDetail, 'materials' | 'entries'>, pieces: number): number {
  const sent = new Map<string, number>();
  for (const e of d.entries) if (e.kind === 'out') for (const l of e.jobwork_entry_lines) sent.set(l.material_id, (sent.get(l.material_id) ?? 0) + n(l.qty));
  return d.materials.filter(m => {
    const listed = m.qty != null ? n(m.qty) : m.per_piece != null ? n(m.per_piece) * pieces : null;
    return !m.removed && listed != null && listed - (sent.get(m.id) ?? 0) > 0.0005;
  }).length;
}

export type TimelineRow =
  | { kind: 'out' | 'in'; date: string; at: string; entry: EntryWithLines }
  | { kind: 'pay'; date: string; at: string; pay: JobworkPayment };

/** Movements and payments in one dated list, oldest first. */
export function timeline(d: Pick<JobDetail, 'entries' | 'payments'>): TimelineRow[] {
  const rows: TimelineRow[] = [
    ...d.entries.map(e => ({ kind: e.kind, date: e.entry_date, at: e.created_at, entry: e }) as TimelineRow),
    ...d.payments.map(p => ({ kind: 'pay', date: p.pay_date, at: p.created_at, pay: p }) as TimelineRow),
  ];
  return rows.sort((a, b) => (a.date === b.date ? a.at.localeCompare(b.at) : a.date.localeCompare(b.date)));
}

/** Quantities added up per unit: "1592.5 m + 12 pcs" ('' when there is nothing to add). */
export function totalByUnit(rows: { unit: string | null | undefined; qty: number }[]): string {
  const by = new Map<string, number>();
  for (const r of rows) if (r.qty) by.set(unitShort(r.unit), (by.get(unitShort(r.unit)) ?? 0) + r.qty);
  return [...by].map(([u, v]) => `${qty(v)} ${u}`).join(' + ');
}

/** A material's rows (one per TP) added together — the job page, the receive sheet and the shared pictures show one
 *  block per material. `items`: its rows, in the job's order. */
export interface MaterialGroup { key: string; name: string; unit: string; rows: number; per_piece: number | null; sent: number; returned: number; used: number | null; held: number; items: MaterialBalance[] }
export function groupBalances(rows: MaterialBalance[]): MaterialGroup[] {
  const by = new Map<string, MaterialGroup>();
  for (const b of rows) {
    const key = `${b.m.name.trim().toLowerCase()}|${b.m.unit}`, g = by.get(key);
    if (!g) by.set(key, { key, name: b.m.name, unit: b.m.unit, rows: 1, per_piece: b.m.per_piece, sent: b.sent, returned: b.returned, used: b.used, held: b.held, items: [b] });
    else { g.rows += 1; g.per_piece = null; g.sent += b.sent; g.returned += b.returned; g.used = g.used == null || b.used == null ? null : g.used + b.used; g.held += b.held; g.items.push(b); }
  }
  return [...by.values()];
}
/** "16 TPs" for fabric rows, "3 lots" for anything else. */
export const rowsWord = (rows: number, unit?: string | null): string => `${rows} ${unit === 'Meter' || unit === 'Yard' ? 'TP' : 'lot'}${rows === 1 ? '' : 's'}`;

/** The lines of one movement added up per material: a material that moved as several rows (a row per TP) reads as one.
 *  `parts`: each row's quantity, in order. */
export function sumLines<L extends { name: string; unit?: string | null; qty: number }>(lines: L[]): (L & { rows: number; parts: number[] })[] {
  const by = new Map<string, L & { rows: number; parts: number[] }>();
  for (const l of lines) {
    const k = `${l.name.trim().toLowerCase()}|${l.unit}`, g = by.get(k);
    if (g) { g.qty += n(l.qty); g.rows += 1; g.parts.push(n(l.qty)); } else by.set(k, { ...l, qty: n(l.qty), rows: 1, parts: [n(l.qty)] });
  }
  return [...by.values()];
}
/** " (16 TPs)" behind a material that moved as several rows — with `list`, every TP: " (3 TPs: 83 · 101 · 127)"; '' for one row. */
export const rowsNote = (g: { rows: number; unit?: string | null; parts?: number[] }, list = false): string =>
  (g.rows > 1 ? ` (${rowsWord(g.rows, g.unit)}${list && g.parts ? ': ' + g.parts.map(qty).join(' · ') : ''})` : '');

/** "30 m flute · 50 pcs lining" — a material sent as several rows adds up: "1592.5 m SLIM GEORGETTE (16 TPs)".
 *  `tps` false (what came back): leftover is one quantity, spread over the rows only to book it, so no TP count. */
export function linesText(lines: { material_id: string; qty: number }[], materials: JobworkMaterial[], tps = true): string {
  const named = lines.map(l => { const m = materials.find(x => x.id === l.material_id); return { name: m?.name ?? 'material', unit: m?.unit, qty: l.qty }; });
  return sumLines(named).map(g => `${qty(g.qty)} ${unitShort(g.unit)} ${g.name}${tps ? rowsNote(g) : ''}`).join(' · ');
}
export const unitShort = (u?: string | null): string =>
  ({ Meter: 'm', Pcs: 'pcs', Head: 'head', Yard: 'yd', Kg: 'kg', Gram: 'g', Set: 'set' } as Record<string, string>)[u ?? ''] ?? (u || '');
