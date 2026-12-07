// Bulk-mode toolbar + Bulk Pay / Bulk Unpay modals + last-batch undo banner.
// Extracted from CashChallan.tsx — parent owns the data + RPC calls.
import { createPortal } from 'react-dom';
import { T, S } from '../../lib/theme';
import { numericKeyDown } from '../../lib/numericInput';
import ChallanKPIs from './ChallanKPIs';
import type { CashChallan } from '../../types/database';
import { useModalLock } from '../../hooks/useModalLock';
import { pendingAfter, pendingList } from './bulkPayShort';

type Challan = Omit<CashChallan, 'created_at' | 'updated_at'> & { created_at: string; updated_at: string };

const PAYMENT_MODES = ['Cash', 'UPI', 'Bank Transfer', 'Cheque', 'Card', 'Other'];

interface Props {
  bulkMode: boolean;
  selectedCount: number;
  payable: Challan[];
  unpayable: Challan[];
  returns: Challan[];
  outstanding: number;
  returnsTotal: number;
  netTotal: number;
  /** Returns are selected alongside another customer's challans. */
  mixedCustomers: boolean;
  bulkBusy: boolean;
  onSelectAll: () => void;
  onClearSelection: () => void;
  // Last batch banner
  lastBatch: { id: string; count: number; mode: string; settled: number } | null;
  undoingBatch: boolean;
  onUndoBatch: () => void;
  onDismissBatch: () => void;
  // Bulk pay modal
  showBulkPay: boolean;
  onOpenBulkPay: () => void;
  onCloseBulkPay: () => void;
  bulkPayMode: string;
  setBulkPayMode: (v: string) => void;
  bulkReceivedAmount: string;
  setBulkReceivedAmount: (v: string) => void;
  bulkPayDate: string;
  setBulkPayDate: (v: string) => void;
  onConfirmBulkPay: () => void;
  // Bulk unpay modal
  showBulkUnpay: boolean;
  onOpenBulkUnpay: () => void;
  onCloseBulkUnpay: () => void;
  onConfirmBulkUnpay: () => void;
}

export default function ChallanBulkActions(p: Props) {
  // A short payment is never written off (owner, 7 Dec 2026): the bills are
  // paid oldest first and what is short stays due on the newest one, which
  // shows as Partial. The box below says which bill that will be.
  useModalLock(p.showBulkPay || p.showBulkUnpay);

  const d = new Date();
  const todayISO = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const recvStr = String(p.bulkReceivedAmount).trim();
  const shortBy = recvStr !== '' && p.netTotal > 0 ? Math.abs(p.netTotal) - (Number(recvStr) || 0) : 0;
  const isShort = shortBy > 0.009;
  // Refund: all the credit left goes back. A typed amount must match it —
  // a part refund would book money that was never handed over.
  const refundMismatch = p.netTotal < 0 && recvStr !== '' && Math.abs((Number(recvStr) || 0) - Math.abs(p.netTotal)) > 0.009;
  const stays = isShort ? pendingAfter(p.payable, (Number(recvStr) || 0) + p.returnsTotal) : [];
  // Nothing would be paid at all: no money typed and no return credit to use.
  const nothingPaid = isShort && stays.length === p.payable.length && stays.every(b => b.untouched);
  const blocked = p.mixedCustomers || refundMismatch || nothingPaid;

  return (
    <>
      {p.bulkMode && (
        <div className="challan-bulk-toolbar" style={{ display: 'flex', gap: 6, marginBottom: 8, alignItems: 'center', flexWrap: 'wrap', padding: '6px 10px', background: T.ac3, border: `1px solid ${T.bd2}`, borderRadius: 6 }}>
          <span style={{ fontSize: 10, color: T.tx2, fontWeight: 600 }}>{p.selectedCount} selected</span>
          <button onClick={p.onSelectAll} style={{ ...S.btnGhost, ...S.btnSm }}>Select Page</button>
          <button onClick={p.onClearSelection} style={{ ...S.btnGhost, ...S.btnSm }}>Clear</button>
          <div style={{ flex: 1 }} />
          {p.payable.length > 0 && <button onClick={p.onOpenBulkPay} style={{ ...S.btnSuccess, ...S.btnSm, padding: '4px 12px' }}>Bulk Pay ({p.payable.length})</button>}
          {p.unpayable.length > 0 && <button onClick={p.onOpenBulkUnpay} style={{ ...S.btnWarn, ...S.btnSm, padding: '4px 12px' }}>Bulk Unpay ({p.unpayable.length})</button>}
        </div>
      )}

      {p.lastBatch && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', marginBottom: 8, background: 'oklch(0.72 0.19 145 / .06)', border: '1px solid oklch(0.72 0.19 145 / .15)', borderRadius: 6 }}>
          <span style={{ fontSize: 10, color: T.gr, fontWeight: 600, flex: 1 }}>
            {p.lastBatch.id}: {p.lastBatch.count} challans paid{p.lastBatch.settled > 0 ? ` + ${p.lastBatch.settled} return credit${p.lastBatch.settled === 1 ? '' : 's'} settled` : ''} via {p.lastBatch.mode}
            {p.lastBatch.settled > 0 && <span style={{ color: T.tx3, fontWeight: 500 }}> — Undo restores the sales and hands the return credits back</span>}
          </span>
          <button disabled={p.undoingBatch} onClick={p.onUndoBatch} style={{ ...S.btnDanger, ...S.btnSm, pointerEvents: p.undoingBatch ? 'none' : 'auto', opacity: p.undoingBatch ? 0.5 : 1 }}>{p.undoingBatch ? 'Undoing…' : 'Undo Batch'}</button>
          <button type="button" onClick={p.onDismissBatch} style={{ ...S.modalClose, margin: '-8px -8px -8px 0' }} aria-label="Dismiss">&#215;</button>
        </div>
      )}

      {p.showBulkPay && createPortal(
        <div style={S.modalOverlay}>
          <div className="modal-inner" style={{ ...S.modalBox, maxWidth: 420, padding: '20px 18px' }} onClick={e => e.stopPropagation()}>
            <div style={{ fontSize: 14, fontWeight: 700, color: T.tx, fontFamily: T.sora, marginBottom: 12 }}>{p.netTotal < 0 ? 'Settle & Refund' : 'Bulk Pay'}</div>
            <ChallanKPIs payableCount={p.payable.length} outstanding={p.outstanding} returnsCount={p.returns.length} returnsTotal={p.returnsTotal} netTotal={p.netTotal} />
            <div style={{ marginBottom: 10 }}>
              <label style={{ ...S.fLabel, display: 'block', marginBottom: 4 }}>{p.netTotal < 0 ? 'Amount Refunded to Customer' : 'Amount Received from Customer'}</label>
              <input type="number" min="0" value={p.bulkReceivedAmount} onKeyDown={e => numericKeyDown(e)} onChange={e => p.setBulkReceivedAmount(e.target.value)} placeholder={String(Math.abs(p.netTotal))} style={{ ...S.fInput, width: '100%', fontFamily: T.mono, fontSize: 14 }} />
              {(() => { const recv = Number(p.bulkReceivedAmount) || 0; const expected = Math.abs(p.netTotal); const diff = recv - expected; if (!p.bulkReceivedAmount || diff === 0) return null;
                if (p.netTotal < 0) return <div style={{ marginTop: 4, fontSize: 10, color: T.re, fontWeight: 600 }}>Refund the full ₹{expected.toLocaleString('en-IN')} — or apply part of the credit from the return instead</div>;
                return <div style={{ marginTop: 4, fontSize: 10, color: T.yl, fontWeight: 600 }}>₹{Math.abs(diff).toLocaleString('en-IN')} {diff > 0 ? 'more than expected' : 'less than expected'}</div>; })()}
            </div>
            {p.mixedCustomers && (
              <div style={{ background: 'rgba(239,68,68,.08)', border: '1px solid rgba(239,68,68,.2)', borderRadius: 6, padding: '8px 10px', fontSize: 11, color: T.re, marginBottom: 10 }}>
                Return credit can only settle the same customer's challans — select one customer at a time.
              </div>
            )}
            <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
              <div style={{ flex: 1 }}>
                <label style={{ ...S.fLabel, display: 'block', marginBottom: 4 }}>{p.netTotal < 0 ? 'Refund Mode' : 'Payment Mode'}</label>
                <select value={p.bulkPayMode} onChange={e => p.setBulkPayMode(e.target.value)} style={{ ...S.fInput, width: '100%', cursor: 'pointer' }}>
                  <option value="">Select...</option>{PAYMENT_MODES.map(m => <option key={m} value={m}>{m}</option>)}
                </select>
              </div>
              <div style={{ flex: 1 }}>
                <label style={{ ...S.fLabel, display: 'block', marginBottom: 4 }}>{p.netTotal < 0 ? 'Refund Date' : 'Payment Date'}</label>
                <input type="date" value={p.bulkPayDate} max={todayISO} onChange={e => p.setBulkPayDate(e.target.value)} style={{ ...S.fInput, width: '100%' }} />
              </div>
            </div>
            {isShort && (nothingPaid
              ? <div style={{ background: 'rgba(239,68,68,.08)', border: '1px solid rgba(239,68,68,.2)', borderRadius: 6, padding: '8px 10px', fontSize: 11, color: T.re, marginBottom: 12 }}>Enter the amount the customer paid.</div>
              : <div style={{ background: 'oklch(0.78 0.18 75 / .06)', border: '1px solid oklch(0.78 0.18 75 / .25)', borderRadius: 6, padding: '8px 10px', fontSize: 11, color: T.yl, marginBottom: 12, lineHeight: 1.5 }}>
                  Customer paid <b>₹{shortBy.toLocaleString('en-IN')} less</b>. Nothing is written off: the oldest bills are paid first and <b>{pendingList(stays)}</b> stay{stays.length === 1 ? 's' : ''} pending{stays.some(b => !b.untouched) ? <> — {stays.filter(b => !b.untouched).map(b => `#${b.number}`).join(', ')} will show as <b>Partial</b></> : null}.
                </div>)}
            <div style={{ display: 'flex', gap: 8 }}>
              <button onClick={p.onCloseBulkPay} style={{ ...S.btnGhost, flex: 1 }}>Cancel</button>
              <button onClick={p.onConfirmBulkPay} disabled={!p.bulkPayMode || p.payable.length === 0 || p.bulkBusy || blocked} style={{ flex: 1, padding: '9px 0', borderRadius: 6, border: 'none', background: p.bulkPayMode ? `linear-gradient(135deg, ${p.netTotal < 0 ? T.re : T.gr}, ${p.netTotal < 0 ? T.reCC : T.grCC})` : 'rgba(255,255,255,0.05)', color: '#fff', fontSize: 11, fontWeight: 600, cursor: p.bulkPayMode && !p.bulkBusy && !blocked ? 'pointer' : 'default', opacity: p.bulkPayMode && !p.bulkBusy && !blocked ? 1 : 0.4 }}>{p.bulkBusy ? 'Processing…' : p.netTotal < 0 ? 'Settle & Refund' : 'Confirm Pay'}</button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {p.showBulkUnpay && createPortal(
        <div style={S.modalOverlay} onClick={p.onCloseBulkUnpay}>
          <div className="modal-inner" style={{ ...S.modalBox, maxWidth: 400, padding: '20px 18px' }} onClick={e => e.stopPropagation()}>
            <div style={{ fontSize: 14, fontWeight: 700, color: T.tx, fontFamily: T.sora, marginBottom: 8 }}>Bulk Unpay</div>
            <div style={{ fontSize: 11, color: T.tx3, marginBottom: 12 }}>This will revert <strong style={{ color: T.yl }}>{p.unpayable.length}</strong> challan{p.unpayable.length !== 1 ? 's' : ''} to unpaid and clear their payment info. Returns cannot be unpaid.</div>
            <div style={{ background: 'rgba(255,255,255,0.02)', border: `1px solid ${T.bd}`, borderRadius: 6, maxHeight: 160, overflowY: 'auto', marginBottom: 14 }}>
              {p.unpayable.map(c => (
                <div key={c.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 10px', borderBottom: `1px solid ${T.bd}`, fontSize: 10 }}>
                  <span style={{ color: T.tx }}>#{c.challan_number} · {c.customer_name}</span>
                  <span style={{ fontFamily: T.mono, color: T.tx2 }}>₹{Number(c.total).toLocaleString('en-IN')}</span>
                </div>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button onClick={p.onCloseBulkUnpay} style={{ ...S.btnGhost, flex: 1 }}>Cancel</button>
              <button onClick={p.onConfirmBulkUnpay} disabled={p.bulkBusy} style={{ flex: 1, padding: '9px 0', borderRadius: 6, border: 'none', background: `linear-gradient(135deg, ${T.yl}, ${T.ylCC})`, color: '#fff', fontSize: 11, fontWeight: 600, cursor: p.bulkBusy ? 'default' : 'pointer', opacity: p.bulkBusy ? 0.5 : 1 }}>{p.bulkBusy ? 'Processing…' : 'Confirm Unpay'}</button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
