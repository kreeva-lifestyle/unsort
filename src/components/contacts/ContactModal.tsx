// Add / edit one contact. Roles are chips: a contact can be a customer, a
// supplier, or both — an existing role cannot be removed here (challans and
// POs reference the record), only added. Saving goes through save_contact
// (one transaction across both masters). Once a challan, order, PO or job
// uses the contact, only its name, phone and (for a supplier) Active switch
// can change (owner, 21 Dec 2026): the other fields lock here and the
// database refuses them too; a new name or phone is copied onto those records.
import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { T, S } from '../../lib/theme';
import { friendlyError } from '../../lib/friendlyError';
import { numericKeyDown } from '../../lib/numericInput';
import { useModalLock } from '../../hooks/useModalLock';
import { useBackClose } from '../../hooks/useBackClose';
import Toggle from '../ui/Toggle';
import { formOf, validateForm, digits, type ContactRow, type ContactForm } from './contactsMerge';
import { saveContact, deleteContact, loadContactUses, usesText, type ContactUses } from './contactsModel';
import ConfirmModal, { useConfirm } from '../ui/ConfirmModal';

const lbl: React.CSSProperties = { ...S.fLabel, marginBottom: 4 };
const lockedField: React.CSSProperties = { opacity: 0.6, cursor: 'not-allowed' };
const roleChip = (on: boolean, locked: boolean): React.CSSProperties => ({
  ...S.btnGhost, minHeight: 36, padding: '6px 14px', fontSize: 12, fontWeight: 600,
  background: on ? T.ac3 : 'transparent', color: on ? T.ac2 : T.tx3, borderColor: on ? T.ac33 : T.bd2,
  cursor: locked ? 'default' : 'pointer', opacity: locked ? 0.85 : 1,
});

export default function ContactModal({ contact, canEdit, onClose, onSaved, addToast }: {
  contact: ContactRow | null;
  canEdit: boolean;
  onClose: () => void;
  onSaved: () => void;
  addToast: (m: string, t?: string) => void;
}) {
  const [f, setF] = useState<ContactForm>(() => formOf(contact));
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [uses, setUses] = useState<ContactUses | null>(null);
  const { ask, modalProps } = useConfirm();
  const errRef = useRef<HTMLDivElement>(null);
  useModalLock();
  useBackClose(true, onClose);
  useEffect(() => { if (error) errRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [error]);
  // A used contact shows its saved values, locked, as the database holds them: the address sits on both
  // records, so any use locks it; GSTIN and notes sit on the supplier record alone. Active stays changeable.
  const applyUses = (u: ContactUses) => {
    setUses(u);
    if (!contact || !usesText(u)) return;
    const o = formOf(contact), sup = u.pos + u.jobs > 0;
    setF(prev => ({ ...prev, address: o.address, ...(sup ? { gstin: o.gstin, notes: o.notes } : {}) }));
  };
  useEffect(() => {
    if (!contact) return;
    let alive = true;
    loadContactUses(contact).then(u => { if (alive) applyUses(u); }).catch(e => { if (alive) addToast(friendlyError(e), 'error'); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const usedOn = usesText(uses);
  const locked = !!usedOn;                                  // the address, and Delete
  const supLocked = !!uses && uses.pos + uses.jobs > 0;     // GSTIN, notes

  const set = (p: Partial<ContactForm>) => setF(prev => ({ ...prev, ...p }));
  const lockedCustomer = !!contact?.customerId;
  const lockedSupplier = !!contact?.vendorId;

  const save = async () => {
    if (saving || !canEdit) return;
    const problem = validateForm(f);
    if (problem) { setError(problem); return; }
    setError('');
    setSaving(true);
    try {
      await saveContact(contact, { ...f, name: f.name.trim(), phone: digits(f.phone) });
      addToast(contact ? `${f.name.trim()} updated` : `${f.name.trim()} added`, 'success');
      onSaved();
    } catch (e) { setError(friendlyError(e)); setSaving(false); return; }
    setSaving(false);
  };
  // Only a contact nothing uses can go: checked afresh here (jobs included),
  // and the RPC re-checks challans, orders and POs.
  const remove = async () => {
    if (!contact || saving || deleting || !canEdit) return;
    setDeleting(true);
    let u: ContactUses;
    try { u = await loadContactUses(contact); } catch (e) { setError(friendlyError(e)); setDeleting(false); return; }
    setDeleting(false);
    if (usesText(u)) { applyUses(u); setError(`${contact.name} is used on ${usesText(u)} — it can't be deleted.`); return; }
    if (!await ask({ title: `Delete ${contact.name}?`, message: 'Allowed only when no challan, order, purchase order or job uses this contact.', confirmLabel: 'Delete', danger: true })) return;
    setDeleting(true);
    try { await deleteContact(contact); addToast(`${contact.name} deleted`, 'success'); onSaved(); }
    catch (e) { setError(friendlyError(e)); setDeleting(false); }
  };
  const onEnter = (e: React.KeyboardEvent) => { if (e.key === 'Enter') { e.preventDefault(); save(); } };
  const ro = !canEdit;

  return createPortal(
    <div style={S.modalOverlay} onClick={canEdit ? undefined : onClose}>
      <div className="modal-inner" style={{ ...S.modalBox, width: 460, display: 'flex', flexDirection: 'column', overflow: 'hidden' }} onClick={e => e.stopPropagation()}>
        <div style={S.modalHead}>
          <span style={S.modalTitle}>{contact ? (canEdit ? 'Edit contact' : 'Contact') : 'New contact'}</span>
          <button type="button" onClick={onClose} style={S.modalClose} aria-label="Close">&#215;</button>
        </div>
        <div style={{ padding: '16px 18px', overflowY: 'auto', WebkitOverflowScrolling: 'touch', flex: 1, minHeight: 0 }}>
          <div style={{ marginBottom: 12 }}>
            <label style={lbl}>Name *</label>
            <input value={f.name} onChange={e => set({ name: e.target.value })} onKeyDown={onEnter} placeholder="Customer or supplier name" readOnly={ro} autoFocus={!contact} style={{ ...S.fInput, width: '100%' }} />
          </div>
          <div style={{ marginBottom: 12 }}>
            <label style={lbl}>Phone {f.asSupplier ? '*' : ''}</label>
            <input value={f.phone} onChange={e => set({ phone: e.target.value.replace(/\D/g, '').slice(0, 12) })} onKeyDown={e => { numericKeyDown(e); onEnter(e); }} inputMode="numeric" placeholder="10 digits" readOnly={ro} style={{ ...S.fInput, width: '100%', fontFamily: T.mono }} />
          </div>
          <div style={{ marginBottom: 12 }}>
            <label style={lbl}>Used as</label>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" aria-pressed={f.asCustomer} disabled={ro || lockedCustomer} onClick={() => set({ asCustomer: !f.asCustomer })}
                title={lockedCustomer ? 'Already a customer — challans reference this record, so the role stays' : 'Show in Cash Challan'} style={roleChip(f.asCustomer, lockedCustomer)}>Customer</button>
              <button type="button" aria-pressed={f.asSupplier} disabled={ro || lockedSupplier} onClick={() => set({ asSupplier: !f.asSupplier })}
                title={lockedSupplier ? 'Already a supplier — POs reference this record, so the role stays' : 'Show in Purchase Orders'} style={roleChip(f.asSupplier, lockedSupplier)}>Supplier</button>
            </div>
          </div>
          {locked && <div style={{ marginBottom: 12, padding: '8px 10px', borderRadius: 6, background: T.ac3, border: `1px solid ${T.ac33}`, fontSize: 11, color: T.tx2, lineHeight: 1.5 }}>
            Used on {usedOn} — {supLocked ? 'only the name, phone and Active switch can change.' : !f.asSupplier ? 'only the name and phone can change.' : 'its address stays as it is.'}
          </div>}
          <div style={{ marginBottom: 12 }}>
            <label style={lbl}>Address</label>
            <textarea value={f.address} onChange={e => set({ address: e.target.value })} rows={2} readOnly={ro || locked} placeholder={locked ? '' : 'Optional'} style={{ ...S.fInput, width: '100%', height: 'auto', minHeight: 56, resize: 'vertical', lineHeight: 1.5, ...(locked ? lockedField : {}) }} />
          </div>
          {f.asSupplier && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12, marginBottom: 12 }}>
              <div>
                <label style={lbl}>GSTIN</label>
                <input value={f.gstin} onChange={e => set({ gstin: e.target.value.toUpperCase() })} onKeyDown={onEnter} readOnly={ro || supLocked} placeholder={supLocked ? '' : 'Optional'} style={{ ...S.fInput, width: '100%', fontFamily: T.mono, ...(supLocked ? lockedField : {}) }} />
              </div>
              <div>
                <label style={lbl}>Active supplier</label>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 36 }}>
                  <Toggle size="sm" on={f.active} label="Active supplier" onToggle={() => { if (!ro) set({ active: !f.active }); }} />
                  <span style={{ fontSize: 11, color: T.tx3 }}>{f.active ? 'shown in the PO picker' : 'hidden from the PO picker'}</span>
                </div>
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                <label style={lbl}>Notes</label>
                <input value={f.notes} onChange={e => set({ notes: e.target.value })} onKeyDown={onEnter} readOnly={ro || supLocked} placeholder={supLocked ? '' : 'Terms, what they supply…'} style={{ ...S.fInput, width: '100%', ...(supLocked ? lockedField : {}) }} />
              </div>
            </div>
          )}
          {contact && <div style={{ fontSize: 10, color: T.tx3, lineHeight: 1.5 }}>A new name or phone also shows on this contact's challans, orders, purchase orders and open jobs.</div>}
          {error && <div role="alert" ref={errRef} style={{ marginTop: 12, background: 'rgba(239,68,68,.08)', border: '1px solid rgba(239,68,68,.2)', borderRadius: 6, padding: '8px 10px', fontSize: 11, color: T.re }}>{error}</div>}
        </div>
        <div style={{ display: 'flex', gap: 8, padding: '12px 18px', borderTop: `1px solid ${T.bd}` }}>
          <button type="button" onClick={onClose} style={{ ...S.btnGhost, minHeight: 40 }}>{canEdit ? 'Cancel' : 'Close'}</button>
          {canEdit && contact && !locked && <button type="button" onClick={remove} title="Only an unused contact can be deleted" style={{ ...S.btnDanger, minHeight: 40, pointerEvents: deleting ? 'none' : 'auto', opacity: deleting ? 0.5 : 1 }}>{deleting ? 'Deleting…' : 'Delete'}</button>}
          {canEdit && <button type="button" onClick={save} style={{ ...S.btnPrimary, flex: 1, minHeight: 40, pointerEvents: saving ? 'none' : 'auto', opacity: saving ? 0.5 : 1 }}>{saving ? 'Saving…' : 'Save contact'}</button>}
        </div>
      </div>
      <ConfirmModal {...modalProps} />
    </div>,
    document.body,
  );
}
