// The order's next steps, right under its rail (Motion Lab 06): Approve,
// Mark sent, Receive, Close remaining / Reopen and Cancel PO, in the order
// the work goes. While a step runs, the row keeps showing the order as it
// was when the button was tapped — the "Approving…" label stays and the
// next steps swap in only when the new stage has landed on the rail
// (waitLanded) — and every write on the sheet waits (the shared `busy`), so
// a second tap never lands on a stale button. Receive opens the receive
// sheet and says how much is still due; Close remaining and Cancel PO open
// their own boxes, which ask why (POCloseModal, POCancelModal).
import { useState } from 'react';
import { supabase } from '../../lib/supabase';
import { S } from '../../lib/theme';
import { friendlyError } from '../../lib/friendlyError';
import { pendingOf } from './POCloseModal';
import { receivedOf } from './PORailCard';
import { fmtQty } from './poStats';
import { TRAVEL_MS } from './PORail';
import type { PurchaseOrder, PurchaseOrderItem } from '../../types/database';

type Step = 'approved' | 'sent' | 'reopen';
const TEXT: Record<Step, { idle: string; busy: string; done: string }> = {
  approved: { idle: 'Approve', busy: 'Approving…', done: 'Purchase order approved' },
  sent: { idle: 'Mark sent', busy: 'Sending…', done: 'Purchase order marked sent' },
  reopen: { idle: 'Reopen', busy: 'Reopening…', done: 'Purchase order reopened' },
};

export default function POStageActions({ po: livePo, items: liveItems, canManage, usedByJobs, onChanged, waitLanded, busy: sheetBusy, holding, setBusy: setSheetBusy, onReceive, onCloseRemaining, onCancel, addToast }: {
  po: PurchaseOrder; items: PurchaseOrderItem[]; canManage: boolean;
  /** A job (not cancelled) is linked to this PO. */
  usedByJobs: boolean;
  /** Re-reads the order. */
  onChanged: () => void | Promise<void>;
  /** Resolves once the rail shows the order's new stage. */
  waitLanded: () => Promise<void>;
  /** The sheet's shared write gate (also held by receipt undo). */
  busy: string; setBusy: (b: string) => void;
  /** The sheet still shows the order as it was while the rail's light travels: its steps wait. */
  holding: boolean;
  onReceive: () => void; onCloseRemaining: () => void; onCancel: () => void;
  addToast: (m: string, t?: string) => void;
}) {
  const [frozen, setFrozen] = useState<{ po: PurchaseOrder; items: PurchaseOrderItem[] } | null>(null);
  const { po, items } = frozen ?? { po: livePo, items: liveItems };
  const busy = (sheetBusy as Step | '');
  const setBusy = (b: Step | '') => { setSheetBusy(b); if (!b) setFrozen(null); };

  const run = async (step: Step) => {
    if (sheetBusy || holding) return;
    setFrozen({ po: livePo, items: liveItems }); setBusy(step);
    try {
      const { error } = await supabase.rpc('set_po_status', { p_po_id: po.id, p_status: step });
      if (error) throw error;
      const landed = waitLanded();
      await onChanged();
      // The safety wait starts once the re-read is back, so a slow network never cuts the flight short.
      await Promise.race([landed, new Promise(r => window.setTimeout(r, TRAVEL_MS + 900))]);
      addToast(TEXT[step].done, 'success');
    } catch (e) { addToast(friendlyError(e), 'error'); }
    setBusy('');
  };

  const open = ['approved', 'sent', 'partially_received'].includes(po.status);
  const canApprove = po.status === 'draft' && canManage;
  // "Mark sent" only before goods start arriving; status changes are manager+ actions.
  const canSend = po.status === 'approved' && canManage;
  const canReceive = open;
  const canClose = open && canManage && items.some(it => pendingOf(it) > 0);
  const canReopen = po.status === 'closed' && canManage;
  // Owner, 21 Dec 2026: a PO goods came on, or a job uses, is never cancelled (Close remaining ends the rest).
  const canCancel = !['completed', 'cancelled'].includes(po.status) && canManage && !usedByJobs && !items.some(it => Number(it.received_qty) > 0);
  if (!canApprove && !canSend && !canReceive && !canClose && !canReopen && !canCancel) return null;

  const got = receivedOf(items);
  const due = got.ordered - got.got;
  const receiveLabel = got.mixed || due <= 0 ? 'Receive' : got.got > 0 ? `Receive remaining ${fmtQty(due)}` : `Receive ${fmtQty(due)}`;
  const wait = { pointerEvents: busy || holding ? 'none' as const : 'auto' as const, opacity: busy || holding ? 0.5 : 1 };
  const btn = (step: Step, look: React.CSSProperties) => (
    <button type="button" onClick={() => run(step)} aria-busy={busy === step} style={{ ...look, ...S.btnLg, ...wait }}>{busy === step ? TEXT[step].busy : TEXT[step].idle}</button>
  );
  return (
    // Keyed on the stage: the next steps mount fresh when it lands, none left fading back from the busy dim.
    <div key={po.status} style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'center', margin: '-2px 0 16px' }}>
      {canApprove && btn('approved', S.btnPrimary)}
      {canSend && btn('sent', S.btnGhost)}
      {canReceive && <button type="button" onClick={onReceive} style={{ ...(canApprove ? S.btnGhost : S.btnPrimary), ...S.btnLg, ...wait }}>{receiveLabel}</button>}
      {canClose && <button type="button" onClick={onCloseRemaining} title="The rest is not coming — write off the balance" style={{ ...S.btnGhost, ...S.btnLg, ...wait }}>Close remaining</button>}
      {canReopen && btn('reopen', S.btnGhost)}
      {canCancel && <button type="button" onClick={onCancel} disabled={!!busy || holding} style={{ ...S.btnDanger, ...S.btnLg, ...wait }}>Cancel PO</button>}
    </div>
  );
}
