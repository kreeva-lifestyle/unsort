// Add a spare part (split out of InventoryExtras.tsx, 23 Dec 2026). The SKU comes first and fills what it
// can (owner: "Make spare part more smart now we know the category and component, size. Auto select based on
// sku."): the category, the sizes the design comes in and, where the design or the SKU says it, the size
// itself (spareFromSku.ts). The person picks the component, and can still change anything picked for them;
// the hint beside a box says where its value came from. A tap outside never closes the form.
import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { supabase } from '../../lib/supabase';
import { friendlyError } from '../../lib/friendlyError';
import { numericKeyDown } from '../../lib/numericInput';
import { T, S, alpha } from '../../lib/theme';
import { useBackClose } from '../../hooks/useBackClose';
import { useProductCatalog, resolveSku } from '../../hooks/useProductCatalog';
import SuggestInput from '../ui/SuggestInput';
import { isDupatta, isLehenga, isBottomType, isBlouse, mfrFromSku } from '../../lib/garmentHelpers';
import { skuFacts, sizeChoice, type SkuFacts, type CategorySource } from './spareFromSku';
import { saveNewSpare } from './spareSave';
import type { Product, ProductComponent } from '../../types/database';

const label: React.CSSProperties = { ...S.fLabel, display: 'block', marginBottom: 4 };
const hint: React.CSSProperties = { fontWeight: 400, textTransform: 'none', letterSpacing: 0, fontSize: 10, color: T.tx3 };
const errBox: React.CSSProperties = { background: alpha(T.re, 0.08), border: `1px solid ${alpha(T.re, 0.2)}`, borderRadius: 6, padding: '8px 10px', fontSize: 11, color: T.re, marginBottom: 10 };
const FROM: Record<CategorySource, string> = { pieces: 'its pieces in Inventory', spares: 'its earlier spare parts', master: 'the master sheet' };

export default function AddSparePart({ products, locations, mfrOptions, onClose, onSaved, addToast }: {
  products: Product[];
  locations: { id: string; name: string }[];
  mfrOptions: string[];
  onClose: () => void;
  onSaved: () => void;
  addToast: (m: string, t?: string) => void;
}) {
  const [sku, setSku] = useState('');
  const [suggest, setSuggest] = useState<string[]>([]);
  const [showDrop, setShowDrop] = useState(false);
  const [productId, setProductId] = useState('');
  const [catPickedFor, setCatPickedFor] = useState<string | null>(null);   // the SKU the person picked the category for
  const [catAutoFor, setCatAutoFor] = useState<string | null>(null);       // the SKU whose category was filled in
  const [facts, setFacts] = useState<SkuFacts | null>(null);
  const [componentId, setComponentId] = useState('');
  const [comps, setComps] = useState<ProductComponent[]>([]);
  const [size, setSize] = useState('');
  const [sizeAuto, setSizeAuto] = useState(true);   // false once the person picks a size
  const [location, setLocation] = useState('');
  const [manufacturer, setManufacturer] = useState('');
  const [qty, setQty] = useState('1');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  useBackClose(true, onClose);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const { index } = useProductCatalog();
  const hit = resolveSku(index, sku);                       // the design in the master sheet, and a size typed after it
  const base = hit ? hit.product.sku_norm : sku.trim();     // DRS200-M → DRS200
  const key = base.toUpperCase();
  const now = facts && facts.key === key ? facts : null;
  const comp = comps.find(c => c.id === componentId);
  const choice = sizeChoice(comp?.name ?? '', hit?.product, hit?.size ?? null);
  const catFrom = now?.productId && now.productId === productId && catPickedFor !== key ? now.source : null;

  // Once the SKU settles: what it says about the category (and the spelling its pieces use).
  useEffect(() => {
    if (key.length < 3) return;
    let alive = true;
    const t = setTimeout(() => { void skuFacts(base, hit?.product, products).then(f => { if (alive) setFacts(f); }); }, 350);
    return () => { alive = false; clearTimeout(t); };
  }, [key, base, hit?.product, products]);
  // The SKU's category goes in, unless the person picked one for this same SKU; one filled in for another
  // SKU goes when this SKU says nothing.
  useEffect(() => {
    if (!now || catPickedFor === key) return;
    if (now.productId) { if (now.productId !== productId) { setProductId(now.productId); setComponentId(''); } if (catAutoFor !== key) setCatAutoFor(key); }
    else if (catAutoFor && catAutoFor !== key) { setProductId(''); setComponentId(''); setCatAutoFor(null); }
  }, [now, key, catPickedFor, productId, catAutoFor]);
  useEffect(() => {
    if (!productId) { setComps([]); return; }
    let alive = true;
    supabase.from('components').select('id, name, product_id, component_code, description, is_critical, created_at').eq('product_id', productId).order('name')
      .then(({ data, error: e }) => { if (!alive) return; if (e) addToast('Failed to load components — ' + friendlyError(e), 'error'); setComps(data || []); });
    return () => { alive = false; };
  }, [productId, addToast]);
  // The size: the only one there is (Dupatta's N/A); else, until the person picks one, what the design or
  // the SKU says (or none); a size picked by hand stays while it fits.
  const opts = choice.options.join('|');
  useEffect(() => {
    const want = choice.options.length === 1 ? choice.options[0] : sizeAuto ? (choice.pick ?? '') : choice.options.includes(size) ? size : '';
    if (size !== want) setSize(want);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `opts` stands for the options
  }, [choice.pick, opts, sizeAuto, size]);

  const typeSku = (v: string) => {
    const auto = mfrFromSku(v);
    if (auto && (!manufacturer || mfrFromSku(sku) === manufacturer)) setManufacturer(auto);
    setSku(v); setSizeAuto(true);   // a size picked for the last SKU gives way to what this one says
  };
  const searchSkus = async (q: string) => {
    if (q.length < 2) { setSuggest([]); return; }
    const { data } = await supabase.from('inventory_items').select('serial_number').ilike('serial_number', `%${q.replace(/[%_]/g, '\\$&')}%`).limit(10);
    const unique = [...new Set((data || []).map(r => r.serial_number).filter((s): s is string => !!s && s.toUpperCase() !== q.trim().toUpperCase()))];
    setSuggest(unique); setShowDrop(unique.length > 0);
  };

  const save = async () => {
    if (saving) return;
    setError('');
    if (!productId || !componentId || !sku.trim() || !size || !location || !manufacturer.trim()) { setError('All mandatory fields (*) are required'); return; }
    const name = comp?.name || '';
    if (isDupatta(name) && size !== 'N/A') { setError('Dupatta must have size "N/A"'); return; }
    if (!isDupatta(name) && size === 'N/A') { setError('N/A is only allowed for Dupatta/Orhni/Chunni/Stole'); return; }
    if (size === 'Semi-Stitched' && !isLehenga(name) && !isBlouse(name)) { setError('Semi-Stitched is only allowed for Lehenga or Blouse'); return; }
    if (isBottomType(name) && (size === 'N/A' || size === 'Semi-Stitched')) { setError('Bottom/Pant requires a specific size (not N/A or Semi-Stitched)'); return; }
    const n = parseInt(qty) || 0;
    if (n < 1) { setError('Initial quantity must be at least 1 (cannot be zero)'); return; }
    // As its pieces spell it, else as the master sheet does, so the spare pairs with its pieces.
    const saveSku = now?.pieceSku || (hit ? hit.product.sku_norm : sku.trim());
    setSaving(true);
    const r = await saveNewSpare({ product_id: productId, product_name: products.find(p => p.id === productId)?.name || '', component_id: componentId, component_name: name,
      sku: saveSku, size, location, manufacturer: manufacturer.trim(), quantity: n, notes: notes.trim() || null });
    setSaving(false);
    if ('error' in r) { setError(r.error); return; }
    if (r.warn) addToast(r.warn, 'error');
    addToast(r.restocked ? 'Spare part restocked — back in the list' : 'Spare part added', 'success');
    onSaved();
  };

  const sizeLocked = choice.options.length === 1 && choice.pick === choice.options[0];
  return createPortal(<div style={S.modalOverlay}>
    <div className="modal-inner" style={S.modalBox} onClick={e => e.stopPropagation()}>
      <div style={{ padding: '13px 18px', borderBottom: `1px solid ${T.bd}`, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span style={{ fontSize: 13, fontWeight: 600, color: T.tx }}>Add Spare Part</span><button type="button" onClick={onClose} style={S.modalClose} aria-label="Close">&#215;</button>
      </div>
      <form onSubmit={e => { e.preventDefault(); void save(); }} style={{ padding: 16 }}>
        <div style={{ marginBottom: 10, position: 'relative' }}>
          <label style={label}>SKU * <span style={hint}>type it first — category and size fill in</span></label>
          <input value={sku} autoFocus onChange={e => { const v = e.target.value; typeSku(v); clearTimeout(timer.current); timer.current = setTimeout(() => void searchSkus(v), 300); }}
            onFocus={() => { if (suggest.length) setShowDrop(true); }} onBlur={() => setTimeout(() => setShowDrop(false), 150)} placeholder="e.g. DRS200" style={{ ...S.fInput, fontFamily: T.mono }} autoComplete="off" />
          {showDrop && suggest.length > 0 && <div style={{ position: 'absolute', left: 0, right: 0, top: '100%', marginTop: 4, background: T.s2, border: `1px solid ${T.bd2}`, borderRadius: 6, maxHeight: 160, overflowY: 'auto', zIndex: 10, boxShadow: '0 8px 20px rgba(0,0,0,.3)' }}>
            {suggest.map(s => <div key={s} onMouseDown={() => { typeSku(s); setShowDrop(false); }} style={{ padding: '10px 12px', cursor: 'pointer', fontSize: 12, fontFamily: T.mono, color: T.ac2, borderBottom: `1px solid ${T.bd}` }}>{s}</div>)}
          </div>}
        </div>
        <div style={{ marginBottom: 10 }}>
          <label style={label}>Category * <span style={hint}>{catFrom ? `filled from ${FROM[catFrom]}` : 'Select product category'}</span></label>
          <select value={productId} onChange={e => { setProductId(e.target.value); setComponentId(''); setCatPickedFor(key); }} style={S.fInput}>
            <option value="">Select category...</option>
            {products.map(p => <option key={p.id} value={p.id}>{p.name}{p.sku ? ` (${p.sku})` : ''}</option>)}
          </select>
        </div>
        <div className="inv-extra-form-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 10 }}>
          <div>
            <label style={label}>Component *</label>
            <select value={componentId} onChange={e => setComponentId(e.target.value)} style={S.fInput} disabled={!productId}>
              <option value="">{productId ? 'Select component...' : 'Pick the category first'}</option>
              {comps.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div>
            <label style={label}>Size * {choice.why && <span style={hint}>{choice.why}</span>}</label>
            <select value={size} onChange={e => { setSize(e.target.value); setSizeAuto(false); }} style={S.fInput} disabled={sizeLocked}>
              <option value="">Select size...</option>
              {choice.options.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
        </div>
        <div style={{ marginBottom: 10 }}>
          <label style={label}>Location *</label>
          <select value={location} onChange={e => setLocation(e.target.value)} style={S.fInput}>
            <option value="">Select location</option>
            {locations.map(l => <option key={l.id} value={l.name}>{l.name}</option>)}
          </select>
        </div>
        <div style={{ marginBottom: 10 }}>
          <label style={label}>Manufacturer *</label>
          <SuggestInput value={manufacturer} onChange={setManufacturer} options={mfrOptions} placeholder="Type or select manufacturer..." style={S.fInput} />
        </div>
        <div className="inv-extra-form-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 12 }}>
          <div>
            <label style={label}>Initial Quantity *</label>
            <input type="number" min="1" step="1" value={qty} onKeyDown={e => numericKeyDown(e)} onChange={e => setQty(e.target.value)} placeholder="1" style={S.fInput} />
          </div>
          <div>
            <label style={label}>Notes</label>
            <input value={notes} onChange={e => setNotes(e.target.value)} placeholder="Optional" style={S.fInput} />
          </div>
        </div>
        {error && <div role="alert" style={errBox}>{error}</div>}
        <div style={{ padding: '14px 0 0', borderTop: `1px solid ${T.bd}`, display: 'flex', justifyContent: 'flex-end', gap: 9 }}>
          <button type="button" onClick={onClose} style={{ ...S.btnGhost, cursor: 'pointer' }}>Cancel</button>
          <button type="submit" style={{ ...S.btnPrimary, opacity: saving ? 0.5 : 1, pointerEvents: saving ? 'none' : 'auto' }}>{saving ? 'Saving...' : 'Add'}</button>
        </div>
      </form>
    </div>
  </div>, document.body);
}
