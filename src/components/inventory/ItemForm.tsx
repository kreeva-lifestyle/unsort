// Add / Edit an inventory line (moved out of Inventory.tsx, 29 Dec 2026). The SKU comes first and fills what
// it can (owner: "adding item should be easy you know which category is there so whether this product is
// semi-stitched … First option is to enter SKU and then Category and all."): the category from the SKU's
// earlier pieces, spare parts or the master sheet, and the size the design says (useItemSkuFill). The person
// can change anything filled in, and the hint beside a box says where its value came from. No Link field
// (owner: "not needed"). The page keeps the form's state and its save (Inventory.tsx handleSubmit). A tap
// outside never closes the form.
import { useCallback, useEffect, useRef, useState } from 'react';
import type React from 'react';
import { createPortal } from 'react-dom';
import { supabase } from '../../lib/supabase';
import { friendlyError } from '../../lib/friendlyError';
import { numericKeyDown } from '../../lib/numericInput';
import { T, S } from '../../lib/theme';
import { mfrFromSku } from '../../lib/garmentHelpers';
import SkuInput from '../ui/SkuInput';
import SuggestInput from '../ui/SuggestInput';
import ItemCompStatus from './ItemCompStatus';
import { useItemSkuFill } from './useItemSkuFill';
import { MARKETPLACES, titleCase, type ItemFormState } from './itemFormModel';

type Comp = { id: string; name: string };
const hint: React.CSSProperties = { fontWeight: 400, textTransform: 'none', letterSpacing: 0, fontSize: 10, color: T.tx3 };
const FROM = { pieces: 'from its earlier pieces', spares: 'from its spare parts', master: 'from the master sheet' } as const;
const row2: React.CSSProperties = { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 12 };

export default function ItemForm({ editing, savedSize, form, setForm, categories, locations, manufacturers, comps, setComps, missing, setMissing, damaged, setDamaged, tags, setTags, saving, onSubmit, onClose, addToast }: {
  editing: boolean;
  savedSize: string;
  form: ItemFormState;
  setForm: React.Dispatch<React.SetStateAction<ItemFormState>>;
  categories: { id: string; name: string }[];
  locations: { id: string; name: string }[];
  manufacturers: string[];
  comps: Comp[];
  setComps: (c: Comp[]) => void;
  missing: Set<string>;
  setMissing: (s: Set<string>) => void;
  damaged: Set<string>;
  setDamaged: (s: Set<string>) => void;
  tags: string;
  setTags: (t: string) => void;
  saving: boolean;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
  addToast: (m: string, t?: string) => void;
}) {
  const [more, setMore] = useState(false);
  const catReq = useRef(0);
  const skuBox = useRef<HTMLDivElement>(null);
  // Add starts in the SKU box. Without preventScroll the browser scrolls the page to show the box while the
  // sheet is still sliding up, and the whole pop-up stays 100px too high on a phone.
  useEffect(() => { if (!editing) skuBox.current?.querySelector('input')?.focus({ preventScroll: true }); }, [editing]);
  // A new category: its parts load, each starting Present (as before); a slower answer for an earlier pick is dropped.
  const setCategory = useCallback((id: string) => {
    const req = ++catReq.current;
    setForm(f => ({ ...f, product_id: id }));
    setMissing(new Set()); setDamaged(new Set()); setComps([]);
    if (!id) return;
    void supabase.from('components').select('id, name').eq('product_id', id).then(({ data, error }) => {
      if (req !== catReq.current) return;
      if (error) { addToast('Could not load the category’s parts — ' + friendlyError(error), 'error'); return; }
      setComps(data || []);
    });
  }, [setForm, setMissing, setDamaged, setComps, addToast]);
  const setSize = useCallback((size: string) => setForm(f => ({ ...f, size })), [setForm]);
  const fill = useItemSkuFill({ sku: form.serial_number, editing, savedSize, productId: form.product_id, parts: comps.map(c => c.name), size: form.size, categories, setCategory, setSize });
  const typeSku = (v: string) => {
    const auto = mfrFromSku(v);
    setForm(f => ({ ...f, serial_number: v, ...(auto && (!f.manufacturer || mfrFromSku(f.serial_number) === f.manufacturer) ? { manufacturer: auto } : {}) }));
    fill.skuTyped();
  };
  const d = fill.design;
  const sheet = d ? [d.category && titleCase(d.category), d.size].filter(Boolean).join(' · ') : '';
  const busy = { opacity: saving ? 0.5 : 1, pointerEvents: saving ? 'none' as const : 'auto' as const };

  return createPortal(
    <div style={S.modalOverlay}>
      <div className="modal-inner" style={S.modalBox} onClick={e => e.stopPropagation()}>
        <div style={S.modalHead}>
          <span style={S.modalTitle}>{editing ? 'Edit' : 'Add'} Item</span>
          <button type="button" onClick={onClose} style={{ cursor: 'pointer', color: T.tx3, fontSize: 18, lineHeight: 1, background: 'none', border: 'none', minWidth: 44, minHeight: 44, margin: -12 }} title="Close" aria-label="Close">&#215;</button>
        </div>
        <form onSubmit={onSubmit} style={{ padding: 16 }}>
          <div ref={skuBox} style={{ marginBottom: 10 }}>
            <label style={S.fLabel}>SKU Code *</label>
            <SkuInput value={form.serial_number} onChange={typeSku} sizes={false} placeholder="e.g. DRS234" style={{ ...S.fInput, fontFamily: T.mono }} aria-label="SKU code" />
            {sheet && <div style={{ fontSize: 11, color: T.tx3, marginTop: 4 }}>Master sheet: {sheet}</div>}
          </div>
          <div style={{ marginBottom: 10 }}>
            <label style={S.fLabel}>Category *{fill.catFrom && <span style={hint}> ({FROM[fill.catFrom]})</span>}</label>
            <select value={form.product_id} disabled={editing} onChange={e => fill.pickCategory(e.target.value)} style={{ ...S.fInput, opacity: editing ? 0.6 : 1 }} aria-label="Category">
              <option value="">Select category</option>
              {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div className="inv-sqs" style={{ display: 'grid', gridTemplateColumns: '1fr 84px 1fr', gap: 10, marginBottom: 12, alignItems: 'end' }}>
            <div>
              <label style={S.fLabel}>Size *{fill.sizeWhy && <span style={hint}> ({fill.sizeWhy})</span>}</label>
              <select value={form.size} onChange={e => fill.pickSize(e.target.value)} style={S.fInput} aria-label="Size">
                {(fill.options.length > 1 || !form.size) && <option value="">Select size...</option>}
                {fill.options.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div>
              <label style={S.fLabel}>Qty *</label>
              <input type="number" inputMode="numeric" min={1} max={9999} step={1} value={form.quantity} onKeyDown={e => numericKeyDown(e)} onChange={e => setForm(f => ({ ...f, quantity: e.target.value }))} aria-label="Quantity (pieces on this line)" style={S.fInput} />
            </div>
            <div>
              <label style={S.fLabel}>Status</label>
              <select value={form.status} onChange={e => setForm(f => ({ ...f, status: e.target.value }))} style={S.fInput} aria-label="Status">
                <option value="unsorted">Unsorted</option><option value="damaged">Damaged</option><option value="completed">Completed</option>
              </select>
            </div>
          </div>
          <div className="two-col" style={row2}>
            <div>
              <label style={S.fLabel}>Location *</label>
              <select value={form.location} required onChange={e => setForm(f => ({ ...f, location: e.target.value }))} style={S.fInput} aria-label="Location">
                <option value="">Select location</option>
                {locations.map(l => <option key={l.id} value={l.name}>{l.name}</option>)}
              </select>
            </div>
            <div>
              <label style={S.fLabel}>Marketplace</label>
              <select value={form.marketplace} onChange={e => setForm(f => ({ ...f, marketplace: e.target.value }))} style={S.fInput} aria-label="Marketplace">
                <option value="">Select</option>
                {MARKETPLACES.map(m => <option key={m} value={m}>{m}</option>)}
              </select>
            </div>
          </div>
          <div style={{ marginBottom: 12 }}>
            <label style={S.fLabel}>Manufacturer *</label>
            <SuggestInput value={form.manufacturer} onChange={v => setForm(f => ({ ...f, manufacturer: v }))} options={manufacturers} placeholder="Type or select manufacturer..." style={S.fInput} inputProps={{ required: true }} />
          </div>
          <ItemCompStatus status={form.status} comps={comps} missing={missing} damaged={damaged} setMissing={setMissing} setDamaged={setDamaged} />
          <button type="button" className="inv-more-fields" onClick={() => setMore(v => !v)} aria-expanded={more} style={{ display: 'none', width: '100%', minHeight: 44, padding: '8px 0', marginBottom: 8, cursor: 'pointer', fontSize: 12, color: T.ac2, fontWeight: 500, textAlign: 'center', background: 'none', border: 'none' }}>{more ? '— Less details' : '+ More details (Order ID, Tags, Notes)'}</button>
          <div className={more ? '' : 'inv-more-content'}>
            <div className="two-col" style={row2}>
              <div><label style={S.fLabel}>Order ID</label><input value={form.order_id} onChange={e => setForm(f => ({ ...f, order_id: e.target.value }))} placeholder="Optional" style={S.fInput} /></div>
              <div><label style={S.fLabel}>Ticket ID</label><input value={form.ticket_id} onChange={e => setForm(f => ({ ...f, ticket_id: e.target.value }))} placeholder="Optional" style={S.fInput} /></div>
            </div>
            <div className="two-col" style={row2}>
              <div><label style={S.fLabel}>Tags <span style={hint}>(comma separated)</span></label><input value={tags} onChange={e => setTags(e.target.value)} placeholder="e.g. urgent, wedding" style={S.fInput} /></div>
              <div><label style={S.fLabel}>Notes</label><input value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} placeholder="Optional" style={S.fInput} /></div>
            </div>
          </div>
          <div style={{ position: 'sticky', bottom: 0, zIndex: 2, padding: '14px 16px', borderTop: `1px solid ${T.bd}`, background: T.s2, display: 'flex', justifyContent: 'flex-end', gap: 9 }}>
            <button type="button" onClick={onClose} style={{ ...S.btnGhost, ...busy }}>Cancel</button>
            <button type="submit" disabled={saving} style={{ ...S.btnPrimary, ...busy }}>{saving ? 'Saving…' : editing ? 'Update' : 'Add'}</button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}
