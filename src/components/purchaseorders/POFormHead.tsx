// The head of the PO form: what it is ("New Purchase Order", "Revise PO #174
// → Rev 2" …), one line under it (the type, or the vendor and status of the
// order being revised), and ×. On a phone the sheet also shows its grab bar.
import { T, S } from '../../lib/theme';
import { PO_TYPE_LABELS, PO_STATUS_LABELS, type PurchaseOrderStatus, type PurchaseOrderType } from '../../types/database';

export default function POFormHead({ editing, amend, duplicate, prefill, vendorName, poType, onClose }: {
  /** The order being edited or revised. */
  editing: { po_number: number; revision: number; status: PurchaseOrderStatus } | null;
  amend: boolean; duplicate: boolean; prefill: boolean;
  vendorName: string; poType: PurchaseOrderType | '';
  onClose: () => void;
}) {
  const title = amend && editing ? `Revise PO #${editing.po_number} → Rev ${editing.revision + 1}` : editing ? `Edit PO #${editing.po_number}` : duplicate ? 'Duplicate Purchase Order' : prefill ? 'New PO from Costing Module' : 'New Purchase Order';
  const sub = amend && editing ? [vendorName, PO_STATUS_LABELS[editing.status]].filter(Boolean).join(' · ') : editing ? 'Draft' : `${poType ? `${PO_TYPE_LABELS[poType]} · ` : ''}not saved yet`;
  return (
    <div style={{ ...S.modalHead, position: 'relative', gap: 8 }}>
      <span className="po-grab" aria-hidden="true" style={{ position: 'absolute', top: 6, left: '50%', width: 40, height: 4, marginLeft: -20, borderRadius: 4, background: T.bd2 }} />
      <div style={{ minWidth: 0 }}>
        <div style={S.modalTitle}>{title}</div>
        <div style={{ fontSize: 12, color: T.tx2, marginTop: 2 }}>{sub}</div>
      </div>
      <button type="button" onClick={onClose} style={{ ...S.modalClose, minWidth: 44, minHeight: 44 }} aria-label="Close">&#215;</button>
    </div>
  );
}
