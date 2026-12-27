// Create / edit / revise a Purchase Order. Self-contained: owns form state,
// computes a live preview total (the server recomputes authoritatively on
// save), and calls create_po_with_items / update_po_with_items (a draft) /
// amend_po (an approved, sent or part-received order — owner's ask: revise
// instead of cancel and re-raise). A revision keeps every line's id so the
// receipts on it stand, never lets a quantity drop below what arrived, keeps
// the vendor, type and PO date as raised, and asks what changed. Only item
// name + qty are mandatory (owner decision) — unit, rate and all header
// charges are optional. Rules and payload: poFormSave. A new order can be
// saved and approved in one step (create_po_approved) by whoever may approve.
// A tap on the dark area outside never closes the form (owner, 27 Nov 2026).
// Look (owner, 27 Dec 2026): the phone design — cards, a bar at the bottom with the total and the
// save buttons, and every problem a refused save found marked on its box (poProblems, display only).
import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { supabase } from '../../lib/supabase';
import { T, S } from '../../lib/theme';
import { useBackClose } from '../../hooks/useBackClose';
import { friendlyError } from '../../lib/friendlyError';
import POFormHeader from './POFormHeader';
import POItemRows, { blankItem, type FormItem } from './POItemRows';
import { toFormItems, chargesOf, hasCharges } from './poRepeat';
import POFormCharges, { type Charges } from './POFormCharges';
import POFormFoot from './POFormFoot';
import POReviseChanges from './POReviseChanges';
import POFormHead from './POFormHead';
import { formProblems } from './poProblems';
import { secTitle, badge } from './poFormStyle';
import { poPayload, num, touchedRow } from './poFormSave';
import { vendorNamed, vendorById } from './VendorPicker';
import { forgetSkuHistory, designCount } from './poSkuHistory';
import { vendorDefaults } from './poVendorDefaults';
import type { PurchaseOrder, PurchaseOrderItem, PurchaseOrderType } from '../../types/database';
import { useModalLock } from '../../hooks/useModalLock';
import { errorFeel } from '../../lib/haptics';

export type EditingPO = PurchaseOrder & { items?: PurchaseOrderItem[] };
/** A pre-filled NEW order (e.g. raised from a costing sheet's purchase plan): any header fields plus draft lines. */
export type POPrefill = Partial<PurchaseOrder> & { items?: Array<Pick<PurchaseOrderItem, 'sku' | 'item_name' | 'fabric_code' | 'quantity' | 'unit' | 'rate'> & Partial<Pick<PurchaseOrderItem, 'id' | 'received_qty' | 'cancelled_at' | 'buffer_qty' | 'component'>>> };

const localToday = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

export default function POForm({ editing, duplicateFrom, prefill, canApprove, onClose, onSaved, addToast }: {
  editing: EditingPO | null;
  duplicateFrom?: EditingPO | null;
  prefill?: POPrefill | null;
  /** Admin / manager on the PO page: a new order also offers "Save and approve". */
  canApprove?: boolean;
  onClose: () => void;
  /** `revision` is set when a revision saved a change; `changed: false` when it saved nothing; `approved` when a new order was saved and approved. */
  onSaved: (r: { id: string; po_number: number; revision?: number; changed?: boolean; approved?: boolean }, isNew: boolean) => void;
  addToast: (m: string, t?: string) => void;
}) {
  const src: POPrefill | null = editing || duplicateFrom || prefill || null;
  // After approval an edit is a revision (amend_po), never the draft's delete-and-rewrite.
  const amend = !!editing && editing.status !== 'draft';
  // Costing link travels with the order it was raised from (or the one being edited).
  const costingId = src?.costing_product_id ?? null;
  const [vendor, setVendor] = useState<{ id: string | null; name: string; phone: string }>({ id: src?.vendor_id ?? null, name: src?.vendor_name ?? '', phone: src?.vendor_phone ?? '' });
  const [poType, setPoType] = useState<PurchaseOrderType | ''>(src?.po_type ?? '');
  const [poDate, setPoDate] = useState(editing?.po_date ?? localToday());
  const [expectedDate, setExpectedDate] = useState(src?.expected_date ?? '');
  // Payment terms are no longer asked (owner, 27 Dec 2026). An order being edited keeps what it has; a new one has none.
  const paymentTerms = editing?.payment_terms ?? '';
  const [notes, setNotes] = useState(src?.notes ?? '');
  // Internal planning count (owner's ask): how many finished pieces this
  // purchase is for. Shown in the app only — never on the shared/printed PO.
  const [forPieces, setForPieces] = useState(src?.for_pieces ? String(src.for_pieces) : '');
  // Lump sum (owner's ask): priced as a whole, so the piece count is optional.
  const [lumpSum, setLumpSum] = useState(!!src?.lump_sum);
  // A cancelled line stays as it is (not on the form, not on a duplicate); an edited line keeps its id (poRepeat).
  const [items, setItems] = useState<FormItem[]>(() => toFormItems(src?.items, !!editing));
  const [showCharges, setShowCharges] = useState(hasCharges(src));
  const [charges, setCharges] = useState<Charges>(chargesOf(src));
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  // A save refused for the vendor is said at the vendor box (vendorTry scrolls to it); a typed name with no contact opens "Add new vendor" (addSignal).
  const [vendorError, setVendorError] = useState(''); const [vendorTry, setVendorTry] = useState(0); const [addSignal, setAddSignal] = useState(0);
  const [saving, setSaving] = useState<'' | 'save' | 'approve'>('');
  // A save was refused for something on the form: every problem is marked (live) until a save gets past the rules.
  const [tried, setTried] = useState(false); const [jump, setJump] = useState(0);

  useModalLock();
  // The message sits in the bar at the bottom, always in view; after a refused save the form scrolls to the first red box.
  const bodyRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (jump) bodyRef.current?.querySelector('[aria-invalid="true"]')?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, [jump]);
  useBackClose(true, () => onClose());
  // When the form opens: the earlier-orders look-up starts fresh, and a copy (Duplicate, Raise POs) takes the
  // vendor's name and phone from Contacts as they are today — not from the old order's own copy.
  useEffect(() => {
    forgetSkuHistory();
    if (editing || !src?.vendor_id) return;
    let alive = true;
    void vendorById(src.vendor_id).then(c => { if (alive && c) setVendor(v => (v.id === c.id ? c : v)); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the form opens
  }, []);

  // Live preview — the server is authoritative, this just mirrors its formula.
  // A cancelled line keeps what arrived on it (quantity = received), and the server's total still counts it.
  const keptCancelled = (editing?.items ?? []).filter(it => it.cancelled_at).reduce((s, it) => s + Math.round(Number(it.rate || 0) * Number(it.quantity || 0) * 100) / 100, 0);
  const subtotal = keptCancelled + items.reduce((s, it) => s + num(it.quantity) * num(it.rate), 0);
  const discAmt = charges.discountType === 'percentage' ? Math.round(subtotal * num(charges.discountValue) / 100 * 100) / 100 : Math.min(Math.max(num(charges.discountValue), 0), subtotal);
  const afterDisc = subtotal - discAmt;
  const taxAmt = Math.round(afterDisc * num(charges.taxPercent) / 100 * 100) / 100;
  const grand = Math.round((afterDisc + taxAmt + num(charges.otherCharges)) * 100) / 100;

  const setItem = (i: number, patch: Partial<FormItem>) => setItems(list => list.map((it, idx) => idx === i ? { ...it, ...patch } : it));
  // Fabric is bought by the meter (owner's rule): new rows on a fabric PO
  // start with unit Meter, and switching the type to fabric fills it into
  // any row whose unit is still empty — a typed unit is never overwritten.
  const addRow = (patch?: Partial<FormItem>) => setItems(list => [...list, { ...blankItem(), ...(poType === 'fabric' ? { unit: 'Meter' } : {}), ...patch }]);
  const changeType = (t: PurchaseOrderType | '') => {
    setPoType(t);
    if (t === 'fabric') setItems(list => list.map(it => (it.unit ? it : { ...it, unit: 'Meter' })));
  };

  // Picking a vendor fills the type and unit from that vendor's latest PO — only what is still empty (poVendorDefaults).
  const pickVendor = async (v: { id: string | null; name: string; phone: string }) => {
    setVendor(v); if (v.id) setVendorError('');
    const d = await vendorDefaults(v);
    if (!d) return;
    setPoType(prev => prev || d.type);
    if (d.unit) setItems(list => list.map(it => (it.unit ? it : { ...it, unit: d.unit })));
  };
  // A line that already has goods in is never removed here — its balance is cancelled from the order.
  const removeRow = (i: number) => setItems(list => list.length > 1 && !list[i]?.received ? list.filter((_, idx) => idx !== i) : list);

  const save = async (approve = false) => {
    if (saving) return;
    setError(''); setVendorError(''); setSaving(approve ? 'approve' : 'save');
    // A saved vendor's name typed in full but not tapped still finds its contact.
    let v = vendor;
    if (!amend && !v.id && v.name.trim()) { const hit = await vendorNamed(v.name); if (hit) { v = hit; setVendor(hit); } }
    const p = poPayload({ vendor: v, poType, poDate, expectedDate, paymentTerms, notes, forPieces, lumpSum, costingId, items, ...charges }, subtotal, amend);
    if ('error' in p) {
      if (p.vendor) { setVendorError(p.error); setVendorTry(n => n + 1); if (p.vendor === 'add') setAddSignal(n => n + 1); } else { setError(p.error); setJump(n => n + 1); }
      setTried(true); setSaving(''); errorFeel(); return; // the error feel on every refused save, even when the message is the same
    }
    setTried(false);
    try {
      forgetSkuHistory(); // a saved order changes what "ordered before" means
      if (editing && amend) {
        // base_revision: the server refuses the save if someone revised the order since this form opened.
        const { data, error: e } = await supabase.rpc('amend_po', { p_po_id: editing.id, p_po: { ...p.p_po, base_revision: editing.revision }, p_items: p.p_items, p_reason: reason.trim() || null });
        if (e) throw e;
        const r = data as { changed: boolean; revision: number };
        onSaved({ id: editing.id, po_number: editing.po_number, changed: r.changed, revision: r.changed ? r.revision : undefined }, false);
      } else if (editing) {
        const { error: e } = await supabase.rpc('update_po_with_items', { p_po_id: editing.id, p_po: p.p_po, p_items: p.p_items });
        if (e) throw e;
        onSaved({ id: editing.id, po_number: editing.po_number }, false);
      } else {
        const { data, error: e } = await supabase.rpc(approve ? 'create_po_approved' : 'create_po_with_items', { p_po: p.p_po, p_items: p.p_items });
        if (e) throw e;
        if (!data?.id) throw new Error('Could not create the purchase order');
        onSaved({ id: data.id, po_number: data.po_number, approved: approve }, true);
      }
    } catch (e) { setError(friendlyError(e)); setSaving(''); return; }
    setSaving('');
  };
  // Once a save was refused: the problems as they stand now. The bar shows the first one poPayload — the rule book the save
  // obeys — would name (a vendor problem is said at the vendor box), the marks show the rest (poProblems).
  const state = { vendor, poType, poDate, expectedDate, paymentTerms, notes, forPieces, lumpSum, costingId, items, ...charges };
  const live = tried ? poPayload(state, subtotal, amend) : null;
  const problems = tried ? formProblems(state, subtotal, amend) : null;
  const first = live && 'error' in live ? (live.vendor ? '' : live.error) : '';
  const shown = tried ? first : error;
  const lines = items.filter(it => touchedRow(it, poType === 'fabric'));
  const units = [...new Set(lines.map(it => it.unit.trim()).filter(Boolean))];

  return createPortal(
    <div style={S.modalOverlay} onClick={e => e.stopPropagation()}>
      {/* Flex column: head fixed, ONE scrolling body, the bar always visible (two scroll areas once fought over the touch). */}
      <div className="modal-inner po-form" style={{ ...S.modalBox, width: 640, display: 'flex', flexDirection: 'column', overflow: 'hidden' }} onClick={e => e.stopPropagation()}>
        <POFormHead editing={editing} amend={amend} duplicate={!!duplicateFrom} prefill={!!prefill} vendorName={vendor.name} poType={poType} onClose={onClose} />
        <div ref={bodyRef} className="po-body" style={{ padding: '16px 18px', overflowY: 'auto', WebkitOverflowScrolling: 'touch', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 14 }}>
          {amend && <div style={{ fontSize: 13, color: T.tx2, lineHeight: 1.5, padding: 12, borderRadius: 14, background: T.bl30, border: `1px solid ${T.bd2}` }}>The vendor, type and PO date stay as raised. What already arrived stays on record — a quantity can be cut only down to it. Every change is kept in the order’s history.</div>}
          <POFormHeader amend={amend} editing={!!editing} vendor={vendor} onPickVendor={pickVendor} vendorError={vendorError} vendorTry={vendorTry} addSignal={addSignal} poType={poType} onType={changeType} poDate={poDate} onPoDate={setPoDate}
            expectedDate={expectedDate} onExpected={setExpectedDate}
            forPieces={forPieces} onPieces={setForPieces} lumpSum={lumpSum} onLumpSum={v => { setLumpSum(v); if (v) setForPieces(''); }} typeMissing={!!problems?.type} piecesProblem={problems?.pieces ?? ''} designs={designCount(items)} addToast={addToast} />
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
            <h3 style={secTitle}>Items *</h3>
            {lines.length > 0 && <span style={badge}>{lines.length}</span>}
            {problems?.noItems && <span style={{ fontSize: 12, color: T.re }}>Add at least one item</span>}
          </div>
          <POItemRows items={items} poType={poType} forPieces={lumpSum ? '' : forPieces} lumpSum={lumpSum} amend={amend} tried={tried} problems={problems?.rows ?? []} vendor={vendor} beforePo={editing?.id} onVendor={pickVendor} onType={changeType} onChange={setItem} onRemove={removeRow} onAdd={addRow} />
          <POFormCharges show={showCharges} onToggle={() => setShowCharges(s => !s)} charges={charges} onCharges={c => setCharges(prev => ({ ...prev, ...c }))}
            notes={notes} onNotes={setNotes} totals={{ subtotal, discAmt, taxAmt, other: num(charges.otherCharges), grand }} lines={lines.length}
            discountProblem={problems?.discount ?? ''} taxProblem={problems?.tax ?? ''} />
          {amend && editing && <POReviseChanges revision={editing.revision + 1} before={editing.items ?? []} items={items} fabric={poType === 'fabric'} beforeGrand={editing.grand_total} grand={grand} reason={reason} onReason={setReason} />}
        </div>
        <POFormFoot lines={lines.length} qty={units.length === 1 ? lines.reduce((s, it) => s + num(it.quantity), 0) : 0} unit={units.length === 1 ? units[0] : ''} grand={grand}
          error={shown} more={problems ? Math.max(0, problems.count - (first ? 1 : 0)) : 0} saving={saving} amend={amend} editing={!!editing} canApprove={!!canApprove} onCancel={onClose} onSave={a => { void save(a); }} />
      </div>
    </div>,
    document.body,
  );
}
