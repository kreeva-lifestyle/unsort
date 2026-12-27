// Receive goods against a PO — the "payments" analog. Per line item shows
// Ordered / Received / Remaining and an input for the qty arriving now
// (defaults to remaining; over-receipt is ALLOWED — a 54 m order may deliver
// 57 m, shown as "+N extra") beside the line's rate, to check against the
// challan or to enter when the order has none (POReceiveRate), with what the
// same fabric cost the last three times under it (PORateTrend), and on a
// fabric order the TPs it came in (POTpEntry, optional). One shared
// challan no. + date + remarks →
// receive_po_items. A challan that covers other orders of the same vendor
// moves to "Receive a challan" (POReceiveChallan) with the number typed.
// Before writing we re-check the server's received totals and rates: if
// another user recorded a receipt (or a rate) while this modal was open, the
// pre-filled numbers are stale and confirming would silently double the
// tally. A tap outside the
// sheet does not close it (what was typed would be lost).
import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { supabase } from '../../lib/supabase';
import { T, S } from '../../lib/theme';
import { useBackClose } from '../../hooks/useBackClose';
import { friendlyError } from '../../lib/friendlyError';
import { numericKeyDown } from '../../lib/numericInput';
import DateInput from '../ui/DateInput';
import type { PurchaseOrder, PurchaseOrderItem } from '../../types/database';
import { useModalLock } from '../../hooks/useModalLock';
import { itemLabel, lineNote } from './poItemLabel';
import type { ChallanStart } from './POReceiveChallan';
import ChallanSeenNote, { useChallanSeen } from './POChallanSeen';
import { Cap, RateBox, RateNote, rateChange, rateError, rateText, sameRate, needsRate, NEEDS_RATE } from './POReceiveRate';
import PORateTrend from './PORateTrend';
import { useRateHistory } from './poRateHistory';
import POTpEntry, { tpNumbers } from './POTpEntry';

const localToday = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const num = (s: string) => { const n = parseFloat(s); return isNaN(n) ? 0 : n; };

export default function POReceive({ po, items: allItems, canManage, onClose, onReceived, onChallan, addToast }: {
  po: PurchaseOrder;
  items: PurchaseOrderItem[];
  /** Admin / manager: may correct a rate the order already has. */
  canManage: boolean;
  onClose: () => void;
  onReceived: () => void;
  /** The challan covers other orders too: receive them together (everything typed so far goes along). */
  onChallan: (typed: ChallanStart) => void;
  addToast: (m: string, t?: string) => void;
}) {
  // A cancelled item takes no more goods (the server refuses it too).
  const items = allItems.filter(it => !it.cancelled_at);
  // Live received totals — starts from the snapshot passed in, refreshed from
  // the server just before submit (see the stale-receipt guard below).
  const [liveRecvd, setLiveRecvd] = useState<Record<string, number>>(() => Object.fromEntries(items.map(it => [it.id, Number(it.received_qty || 0)])));
  const recvdOf = (it: PurchaseOrderItem) => liveRecvd[it.id] ?? Number(it.received_qty || 0);
  const remainingOf = (it: PurchaseOrderItem) => Math.max(0, Number(it.quantity) - recvdOf(it));
  const [qty, setQty] = useState<Record<string, string>>(() => Object.fromEntries(items.map(it => [it.id, String(Math.max(0, Number(it.quantity) - Number(it.received_qty || 0)))])));
  // The order's rates (refreshed with the totals) and what is typed in each rate box, filled with them.
  const [liveRate, setLiveRate] = useState<Record<string, number | null>>(() => Object.fromEntries(items.map(it => [it.id, it.rate ?? null])));
  const [rate, setRate] = useState<Record<string, string>>(() => Object.fromEntries(items.map(it => [it.id, rateText(it.rate)])));
  const [date, setDate] = useState(localToday());
  // TPs per line (fabric orders): with any typed, "Arrived now" is their total.
  const [tps, setTps] = useState<Record<string, string[] | undefined>>({});
  // With no TP left typed ("No TPs", × on the last one, a box emptied), Arrived goes back to what is still to come.
  const setLineTps = (id: string, v: string[] | undefined) => {
    setTps(m => ({ ...m, [id]: v }));
    const n = tpNumbers(v), it = items.find(x => x.id === id);
    if (n?.length) setQty(m => ({ ...m, [id]: String(Math.round(n.reduce((a, b) => a + b, 0) * 1000) / 1000) }));
    else if (n && it) setQty(m => ({ ...m, [id]: String(remainingOf(it)) }));
  };
  const [remarks, setRemarks] = useState('');
  const [challan, setChallan] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  // The same challan number on this vendor's earlier receipts: a note, never a block.
  const seen = useChallanSeen({ id: po.vendor_id, name: po.vendor_name }, challan);
  // What each fabric cost the last three times, drawn under its line.
  const past = useRateHistory(po.id);

  useModalLock();
  // The error box sits at the bottom of a long scrolling sheet; on a phone the
  // user is usually scrolled up at the failing field, so bring it into view.
  const errRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (error) errRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [error]);
  useBackClose(true, () => onClose());

  const unrated = (it: PurchaseOrderItem) => needsRate(num(qty[it.id] || ''), rate[it.id], liveRate[it.id]);
  const submit = async () => {
    if (saving) return;
    setError('');
    const badTp = items.find(it => tps[it.id] && !tpNumbers(tps[it.id]));
    if (badTp) { setError(`${itemLabel(badTp)}: a TP must be a number above 0 (at most 3 decimals)`); return; }
    const wrong = items.find(it => rateError(rate[it.id]));
    if (wrong) { setError(`${itemLabel(wrong)}: ${rateError(rate[wrong.id])}`); return; }
    const unpriced = items.find(unrated);
    if (unpriced) { setError(`${itemLabel(unpriced)}: ${NEEDS_RATE}`); return; }
    // A line goes along when something arrived on it, or its rate was entered / corrected.
    const receipts = items
      .map(it => ({ it, q: num(qty[it.id] || ''), r: rateChange(rate[it.id], liveRate[it.id]) }))
      .filter(({ q, r }) => q > 0 || r !== undefined)
      .map(({ it, q, r }) => { const t = q > 0 ? tpNumbers(tps[it.id]) : null; return { po_item_id: it.id, received_qty: q, ...(r !== undefined ? { rate: r } : {}), ...(t?.length ? { tps: t } : {}) }; });
    if (!receipts.some(r => r.received_qty > 0)) { setError('Enter a received quantity for at least one item'); return; }
    // Over-receipt is allowed — a 54 m order may deliver 57 m. No remaining cap.
    setSaving(true);
    // Stale-receipt guard: if someone else received against this PO while the
    // modal was open, the pre-filled "remaining" quantities would double-count.
    // Refresh the totals and make the user confirm against the fresh numbers.
    try {
      const { data: fresh, error: fe } = await supabase.from('purchase_order_items').select('id, received_qty, rate').eq('po_id', po.id);
      if (fe) throw fe;
      const rows = (fresh as { id: string; received_qty: number; rate: number | null }[] | null) || [];
      const freshMap = Object.fromEntries(rows.map(r => [r.id, Number(r.received_qty || 0)]));
      const freshRate = Object.fromEntries(rows.map(r => [r.id, r.rate ?? null]));
      const repriced = items.filter(it => !sameRate(freshRate[it.id], liveRate[it.id]));
      if (repriced.length || items.some(it => (freshMap[it.id] ?? 0) !== recvdOf(it))) {
        // A line someone else received on now offers what is still to come — confirming again must not book it twice.
        const moved = items.filter(it => (freshMap[it.id] ?? 0) !== recvdOf(it));
        setQty(m => ({ ...m, ...Object.fromEntries(moved.map(it => [it.id, String(Math.max(0, Number(it.quantity) - (freshMap[it.id] ?? 0)))])) }));
        setTps(m => ({ ...m, ...Object.fromEntries(moved.map(it => [it.id, undefined])) }));
        setLiveRecvd(freshMap);
        setLiveRate(freshRate);
        // A line someone else priced shows that rate now, whatever was typed in its box.
        setRate(m => ({ ...m, ...Object.fromEntries(repriced.map(it => [it.id, rateText(freshRate[it.id])])) }));
        setError('This PO just changed — someone else recorded a receipt or a rate on it. The numbers above are now up to date; review them and confirm again.');
        setSaving(false);
        return;
      }
    } catch (e) { setError(friendlyError(e)); setSaving(false); return; }
    try {
      const p_receipts = receipts.map(r => ({ ...r, receipt_date: date || null, remarks: remarks.trim() || null, challan_no: challan.trim() || null }));
      const { error: e } = await supabase.rpc('receive_po_items', { p_po_id: po.id, p_receipts });
      if (e) throw e;
      addToast(receipts.some(r => 'rate' in r) ? 'Receipt recorded — rate saved on the order' : 'Receipt recorded', 'success');
      onReceived();
    } catch (e) { setError(friendlyError(e)); setSaving(false); return; }
    setSaving(false);
  };

  return createPortal(
    <div style={S.modalOverlay} onClick={e => e.stopPropagation()}>
      <div className="modal-inner" style={{ ...S.modalBox, width: 560, display: 'flex', flexDirection: 'column', overflow: 'hidden' }} onClick={e => e.stopPropagation()}>
        <div style={S.modalHead}>
          <span style={S.modalTitle}>Receive — PO #{po.po_number}</span>
          <button type="button" onClick={onClose} style={S.modalClose} aria-label="Close">&#215;</button>
        </div>
        <div style={{ padding: '16px 18px', overflowY: 'auto', WebkitOverflowScrolling: 'touch', flex: 1, minHeight: 0 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {items.map(it => {
              const rem = remainingOf(it);
              const recvd = recvdOf(it);
              const over = recvd - Number(it.quantity);
              return (
                <div key={it.id} style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 10px', alignItems: 'center', padding: '8px 10px', background: T.glass1, border: `1px solid ${T.bd}`, borderRadius: 8 }}>
                  <div style={{ flex: '1 1 180px', minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, color: T.tx, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{itemLabel(it)}</div>
                    {lineNote(it) && <div style={{ fontSize: 11, color: T.tx2, marginTop: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{lineNote(it)}</div>}
                    <div style={{ fontSize: 10, color: T.tx3, fontFamily: T.mono, marginTop: 2 }}>
                      Ordered {Number(it.quantity)}{it.unit ? ` ${it.unit}` : ''} · Received {recvd} · {over > 0
                        ? <span style={{ color: T.yl }}>+{over} extra</span>
                        : <span style={{ color: rem <= 0 ? T.gr : T.yl }}>Remaining {rem}</span>}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8, marginLeft: 'auto' }}>
                    <RateBox label={itemLabel(it)} unit={it.unit} current={liveRate[it.id]} value={rate[it.id] ?? ''} canManage={canManage}
                      onChange={v => setRate(m => ({ ...m, [it.id]: v }))} onEnter={submit} missing={unrated(it)} />
                    <Cap text={tpNumbers(tps[it.id])?.length ? 'Arrived (TPs)' : 'Arrived now'}>
                      <input value={qty[it.id] ?? ''} onChange={e => setQty(m => ({ ...m, [it.id]: e.target.value }))} readOnly={!!tpNumbers(tps[it.id])?.length}
                        onKeyDown={e => { numericKeyDown(e); if (e.key === 'Enter') submit(); }} inputMode="decimal" placeholder="0"
                        aria-label={`Arrived now — ${itemLabel(it)}`} style={{ ...S.fInput, width: 80, fontFamily: T.mono, textAlign: 'right' }} />
                    </Cap>
                  </div>
                  <RateNote unit={it.unit} quantity={Number(it.quantity)} current={liveRate[it.id]} value={rate[it.id]} needed={unrated(it)} />
                  {po.po_type === 'fabric' && <POTpEntry label={itemLabel(it)} unit={it.unit} remaining={rem} tps={tps[it.id]} onChange={v => setLineTps(it.id, v)} />}
                  <PORateTrend points={past.byItem?.[it.id] ?? (past.byItem ? [] : undefined)} failed={past.failed} unit={it.unit} material={po.po_type === 'material'}
                    now={rateError(rate[it.id]) ? null : num(rate[it.id] ?? '') || (liveRate[it.id] ?? null)} onUse={liveRate[it.id] == null ? v => setRate(m => ({ ...m, [it.id]: String(v) })) : undefined} />
                </div>
              );
            })}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10, marginTop: 12 }}>
            <div><label style={S.fLabel}>Challan no.</label><input value={challan} onChange={e => setChallan(e.target.value)} maxLength={40} placeholder="e.g. TK/4411" style={{ ...S.fInput, fontFamily: T.mono }} /></div>
            <div><label style={S.fLabel}>Receipt date</label><DateInput value={date} onChange={e => setDate(e.target.value)} style={{ width: '100%' }} /></div>
            <div><label style={S.fLabel}>Remarks</label><input value={remarks} onChange={e => setRemarks(e.target.value)} placeholder="Optional" style={S.fInput} /></div>
          </div>
          <ChallanSeenNote no={challan} seen={seen} />
          <button type="button" onClick={() => (items.some(it => tpNumbers(tps[it.id])?.length)
            ? setError('TPs cannot go on a challan with other orders yet — receive this order on its own to keep its TPs, or tap "No TPs — one lot" first.')
            : onChallan({ challanNo: challan.trim(), date, remarks, qty, rate, recvd: Object.fromEntries(items.map(it => [it.id, recvdOf(it)])) }))} className="touch44"
            style={{ border: 'none', background: 'none', color: T.ac2, fontSize: 12, fontWeight: 600, cursor: 'pointer', padding: '8px 0 0', textAlign: 'left' }}>
            This challan has other orders from {po.vendor_name} too? Receive them together →
          </button>
          {error && <div role="alert" ref={errRef} style={{ marginTop: 12, background: 'oklch(0.63 0.22 25 / .08)', border: '1px solid oklch(0.63 0.22 25 / .2)', borderRadius: 6, padding: '8px 10px', fontSize: 11, color: T.re }}>{error}</div>}
        </div>
        <div style={{ padding: '12px 18px', borderTop: `1px solid ${T.bd}`, display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button onClick={onClose} style={{ ...S.btnGhost, minHeight: 44 }}>Cancel</button>
          <button onClick={submit} disabled={saving} style={{ ...S.btnPrimary, minHeight: 44, pointerEvents: saving ? 'none' : 'auto', opacity: saving ? 0.5 : 1 }}>{saving ? 'Saving…' : 'Confirm receipt'}</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
