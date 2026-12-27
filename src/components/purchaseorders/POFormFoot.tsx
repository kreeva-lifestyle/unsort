// The bar at the bottom of the PO form (phone design, owner 27 Dec 2026): how
// many lines and what the order adds up to, what still stops the save, and
// the save buttons — always in view while the form scrolls. A new order that
// may be approved gets "Save draft" and "Save and approve" side by side; on a
// phone its Cancel goes (the × and the phone's Back still close the form).
// Every other case keeps Cancel beside its one save button.
import { T, S, alpha } from '../../lib/theme';
import { fmtQty, unitOf } from './poStats';
import { money } from './poFormStyle';

export default function POFormFoot({ lines, qty, unit, grand, error, more, saving, amend, editing, canApprove, onCancel, onSave }: {
  /** Lines typed into, and their quantity when they all share one unit (unit '' otherwise). */
  lines: number; qty: number; unit: string;
  grand: number;
  /** The first thing that stops the save (or the server's refusal); '' when nothing. */
  error: string;
  /** How many more problems are marked on the form. */
  more: number;
  saving: '' | 'save' | 'approve';
  amend: boolean; editing: boolean; canApprove: boolean;
  onCancel: () => void;
  onSave: (approve: boolean) => void;
}) {
  const wait: React.CSSProperties = { minHeight: 48, fontSize: 14, pointerEvents: saving ? 'none' : 'auto', opacity: saving ? 0.5 : 1 };
  const approve = canApprove && !editing;
  const summary = lines === 0 ? 'No items yet' : `${lines} ${lines === 1 ? 'item' : 'items'}${unit && qty > 0 ? ` · ${fmtQty(qty)} ${unitOf(unit)}` : ''}`;
  return (
    <div className="po-foot" style={{ padding: '12px 18px', borderTop: `1px solid ${T.bd2}`, background: T.s, display: 'flex', flexDirection: 'column', gap: 10, flexShrink: 0 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 13, color: T.tx2 }}>
        <span>{summary}</span>
        <span style={{ fontFamily: T.mono, fontWeight: 600, color: T.tx }}>{money(grand)}</span>
      </div>
      {(error || more > 0) && (
        <div role="alert" style={{ background: alpha(T.re, 0.08), border: `1px solid ${alpha(T.re, 0.25)}`, borderRadius: T.rSm, padding: '8px 10px', fontSize: 12, lineHeight: 1.45, color: T.re }}>
          {error}
          {more > 0 && <div style={{ fontSize: 11, marginTop: error ? 2 : 0 }}>{error ? `${more} more to fix` : `${more} to fix`} — marked in red above</div>}
        </div>
      )}
      <div style={{ display: 'flex', gap: 10 }}>
        <button type="button" onClick={onCancel} className={approve ? 'po-cancel-x' : undefined} style={{ ...S.btnGhost, ...wait, flex: '1 1 0', color: T.tx2 }}>Cancel</button>
        {/* A new order: "Save draft" for someone else to approve, or save and approve it in one step. */}
        <button type="button" onClick={() => onSave(false)} disabled={!!saving} style={{ ...(approve ? S.btnGhost : S.btnPrimary), ...wait, flex: approve ? '1 1 0' : '1.4 1 0' }}>{saving === 'save' ? 'Saving…' : amend ? 'Save revision' : editing ? 'Save changes' : 'Save draft'}</button>
        {approve && <button type="button" onClick={() => onSave(true)} disabled={!!saving} style={{ ...S.btnPrimary, ...wait, flex: '1.4 1 0' }}>{saving === 'approve' ? 'Saving…' : 'Save and approve'}</button>}
      </div>
    </div>
  );
}
