// On a revision, the "Changes in Rev N" card above "What changed and why"
// (phone design, owner 27 Dec 2026): each line whose quantity or rate moved,
// lines added and lines taken off, and the total before and after. Read-only —
// it compares the form with the order as it was opened; the saved history
// (PORevisions) stays the record. Under it, the "What changed and why" box.
import { T, S } from '../../lib/theme';
import { card, meta, lbl, money } from './poFormStyle';
import { fmtQty, unitOf } from './poStats';
import { touchedRow } from './poFormSave';
import type { FormItem } from './POItemRows';
import type { PurchaseOrderItem } from '../../types/database';

const num = (s: string) => { const n = parseFloat(s); return isNaN(n) ? 0 : n; };
const name = (x: { item_name: string; fabric_code?: string | null }) => [x.item_name.trim(), (x.fabric_code || '').trim()].filter(Boolean).join(' ');

export default function POReviseChanges({ revision, before, items, fabric, beforeGrand, grand, reason, onReason }: {
  /** The revision this save makes. */
  revision: number;
  /** The order's lines as it was opened (cancelled ones included; they stay as they are). */
  before: PurchaseOrderItem[];
  items: FormItem[];
  fabric: boolean;
  beforeGrand: number | null;
  grand: number;
  /** What changed and why (optional; saved with the revision). */
  reason: string; onReason: (v: string) => void;
}) {
  const rows: { label: string; value: string; color?: string }[] = [];
  for (const it of items) {
    if (!it.id) { if (touchedRow(it, fabric) && num(it.quantity) > 0) rows.push({ label: name(it) || 'New line', value: `+ ${fmtQty(num(it.quantity))} ${unitOf(it.unit)}`, color: T.gr }); continue; }
    const was = before.find(b => b.id === it.id);
    if (!was) continue;
    const u = unitOf(it.unit || was.unit);
    if (Number(was.quantity) !== num(it.quantity)) rows.push({ label: name(it), value: `${fmtQty(Number(was.quantity))} → ${fmtQty(num(it.quantity))} ${u}` });
    const oldRate = was.rate == null ? null : Number(was.rate), newRate = it.rate.trim() === '' ? null : num(it.rate);
    if (oldRate !== newRate) rows.push({ label: `${name(it)} rate`, value: `${oldRate == null ? '—' : money(oldRate)} → ${newRate == null ? '—' : money(newRate)}` });
  }
  for (const b of before) if (!b.cancelled_at && !items.some(it => it.id === b.id)) rows.push({ label: name(b), value: 'taken off', color: T.yl });
  const totalMoved = beforeGrand != null && Math.round(beforeGrand * 100) !== Math.round(grand * 100);
  return (
    <>
    <section style={{ ...card, padding: '14px 16px', gap: 8 }}>
      <h3 style={{ margin: 0, fontSize: 14, fontWeight: 600, color: T.tx }}>Changes in Rev {revision}</h3>
      {rows.length === 0 && !totalMoved && <p style={{ ...meta, margin: 0 }}>Nothing changed yet.</p>}
      {rows.map((r, i) => (
        <div key={i} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 13 }}>
          <span style={{ color: T.tx2, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.label}</span>
          <span style={{ fontFamily: T.mono, color: r.color ?? T.tx, flexShrink: 0 }}>{r.value}</span>
        </div>
      ))}
      {totalMoved && (
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 13, borderTop: `1px solid ${T.bd2}`, paddingTop: 8 }}>
          <span style={{ color: T.tx2 }}>Grand total</span><span style={{ fontFamily: T.mono, color: T.tx }}>{money(beforeGrand ?? 0)} → {money(grand)}</span>
        </div>
      )}
    </section>
    <div style={{ ...card, padding: '14px 16px', gap: 0 }}>
      <label style={lbl}>What changed and why</label>
      <textarea value={reason} onChange={e => onReason(e.target.value)} rows={2} placeholder="Optional — e.g. vendor short on red" aria-label="Reason for the revision" style={{ ...S.fInput, width: '100%', height: 'auto', minHeight: 64, resize: 'vertical', fontFamily: T.sans, padding: '10px 12px' }} />
    </div>
    </>
  );
}
