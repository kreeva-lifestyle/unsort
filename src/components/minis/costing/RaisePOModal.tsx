// Raise draft POs from a costing sheet's purchase plan (owner's ask): one
// supplier block = one PO. Each block opens the REAL PO form pre-filled —
// vendor (matched to the vendor list by name, else the name alone), type
// (fabric when every line is labelled Fabric, else material; a line with no
// label counts as fabric when it is by the metre/yard), the
// product SKU on every line, sub-material as item name, material code as
// fabric code, buy quantity, unit, costing rate, pieces — and the costing
// id, so the PO remembers where it came from. The user reviews and saves;
// nothing is written until they do. Each line takes an optional buffer in
// its own unit (e.g. +10 Meter for wastage); it is added to the PO quantity
// and the cost — pieces to make stay the same — and saved on the PO line
// (buffer_qty), so the PO shows "N for 48 pcs + buffer" from then on. The
// costing's component (LEHENGA, DUPATTA …) fills the PO line's "Fabric is
// for"; the same cloth for two components is ONE line for both
// (raiseLines.ts — owner, 8 Dec 2026). A tap on the dark area outside does
// not close this sheet (the buffers typed would be lost) — owner, 27 Nov 2026.
// A line labelled Jobwork is not bought on a PO (owner, 27 Dec 2026): it is
// listed under "Jobwork · no PO", to be raised as a job work order.
import { useState, useEffect, Suspense } from 'react';
import { createPortal } from 'react-dom';
import { supabase } from '../../../lib/supabase';
import { T, S } from '../../../lib/theme';
import { friendlyError } from '../../../lib/friendlyError';
import { retryImport } from '../../../lib/retryImport';
import { useModalLock } from '../../../hooks/useModalLock';
import { useBackClose } from '../../../hooks/useBackClose';
import { CostingProduct, purchasePlan, money, num } from './costingModel';
import { numericKeyDown } from '../../../lib/numericInput';
import { loadInhouse, saveInhouse, isInhouse } from './inhouse';
import { raiseLines, vendorPicks } from './raiseLines';
import { roundUp } from '../../purchaseorders/roundUp';
import type { POPrefill } from '../../purchaseorders/POForm';
import VendorSwitch from './VendorSwitch';

const POForm = retryImport(() => import('../../purchaseorders/POForm'));

type Vendor = { id: string; name: string; phone: string };
const FABRIC_UNITS = new Set(['Meter', 'Yard']);
const qty = (n: number) => n.toLocaleString('en-IN', { maximumFractionDigits: 2 });

export default function RaisePOModal({ product, pieces, onClose, addToast, onPickSupplier }: {
  product: CostingProduct;
  pieces: number;
  onClose: () => void;
  addToast: (m: string, t?: string) => void;
  /** Makes supplier k the default of component ci / sub si, for each pick (saved on the costing in one go). */
  onPickSupplier: (picks: Array<{ ci: number; si: number; k: number }>) => Promise<void>;
}) {
  const plan = purchasePlan(product.components, pieces);
  const { suppliers } = plan;
  // Buffer per line (keyed by the line's key), in that line's unit.
  const [buffer, setBuffer] = useState<Record<string, string>>({});
  const lines = raiseLines(plan.lines).map(l => {
    // Plan + the typed buffer, rounded up to a whole number; the round-up joins the buffer (roundUp).
    const totalQty = roundUp(l.planQty + Math.max(0, num(buffer[l.key]))).qty;
    const extra = Math.round((totalQty - l.planQty) * 100) / 100;
    return { ...l, extra, totalQty, cost: Math.round(totalQty * l.rate * 100) / 100 };
  });
  // The line's label (costingKinds); an unlabelled line keeps the old rule — by the metre/yard is fabric, never jobwork.
  const kindOf = (l: { parts: { ci: number; si: number }[]; unit: string }) => product.components[l.parts[0].ci]?.subs[l.parts[0].si]?.kind ?? (FABRIC_UNITS.has(l.unit) ? 'fabric' : 'material');
  const buyLines = lines.filter(l => kindOf(l) !== 'jobwork');
  // Vendor list is small by nature; one fetch, matched case-insensitively.
  const [vendors, setVendors] = useState<Map<string, Vendor> | null>(null);
  const [raised, setRaised] = useState<Record<string, number>>({});
  const [openFor, setOpenFor] = useState<string | null>(null);
  // In-house work (stitching, cutting, ironing…) costs the product but gets
  // no PO. Shared list; "Mark in-house" / "Needs a PO" edit it right here.
  const [inhouse, setInhouse] = useState<string[]>([]);
  useModalLock();
  useBackClose(!openFor, onClose);

  useEffect(() => {
    let alive = true;
    supabase.from('po_vendors').select('id, name, phone').or('is_active.is.null,is_active.eq.true').limit(500)
      .then(({ data, error }) => {
        if (!alive) return;
        if (error) { addToast(friendlyError(error), 'error'); setVendors(new Map()); return; }
        setVendors(new Map(((data as Vendor[] | null) || []).map(v => [v.name.trim().toUpperCase(), v])));
      });
    loadInhouse().then(({ names, error }) => { if (!alive) return; if (error) addToast(friendlyError(error), 'error'); setInhouse(names); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const setInhouseFor = async (sup: string, on: boolean) => {
    const next = on ? [...inhouse, sup.trim().toUpperCase()] : inhouse.filter(n => n !== sup.trim().toUpperCase());
    const err = await saveInhouse(next);
    if (err) { addToast(friendlyError(err), 'error'); return; }
    setInhouse(next); addToast(on ? `${sup} marked in-house — no PO` : `${sup} will get a PO`, 'success');
  };
  const vendorSuppliers = suppliers.filter(s => !isInhouse(inhouse, s) && buyLines.some(l => l.supplier === s));
  const jobSuppliers = suppliers.filter(s => !isInhouse(inhouse, s) && lines.some(l => l.supplier === s && kindOf(l) === 'jobwork'));
  const inhouseSuppliers = suppliers.filter(s => isInhouse(inhouse, s));

  const vendorFor = (sup: string) => vendors?.get(sup.trim().toUpperCase()) ?? null;
  const prefillFor = (sup: string): POPrefill => {
    const rows = buyLines.filter(l => l.supplier === sup);
    const v = vendorFor(sup);
    return {
      vendor_id: v?.id ?? null, vendor_name: v?.name ?? sup, vendor_phone: v?.phone ?? null,
      po_type: rows.every(l => kindOf(l) === 'fabric') ? 'fabric' : 'material',
      for_pieces: pieces, costing_product_id: product.id,
      items: rows.map(l => ({ sku: product.sku, item_name: l.sub, fabric_code: l.materialCode || null, component: l.component || null, quantity: l.totalQty, buffer_qty: l.extra, unit: l.unit, rate: l.rate > 0 ? l.rate : null })),
    };
  };

  return createPortal(
    <div style={S.modalOverlay} onClick={e => e.stopPropagation()}>
      <div className="modal-inner" style={{ ...S.modalBox, width: 640, display: 'flex', flexDirection: 'column', overflow: 'hidden' }} onClick={e => e.stopPropagation()}>
        <div style={S.modalHead}>
          <span style={S.modalTitle}>Raise POs — {product.sku} × {pieces} pcs</span>
          <button type="button" onClick={onClose} style={S.modalClose} aria-label="Close">&#215;</button>
        </div>
        <div style={{ padding: '16px 18px', overflowY: 'auto', WebkitOverflowScrolling: 'touch', flex: 1, minHeight: 0 }}>
          <div style={{ fontSize: 11, color: T.tx3, marginBottom: 12, lineHeight: 1.5 }}>
            One draft PO per supplier, filled from the purchase plan. The same cloth for two parts is one line, for both. Each opens in the PO form for you to check before saving — the PO links back to this costing. Jobwork lines and in-house work are listed at the bottom and get no PO.
          </div>
          {vendorSuppliers.length === 0 && <div style={{ padding: '18px 0', textAlign: 'center', color: T.tx3, fontSize: 11 }}>Everything on this sheet is in-house or job work — nothing to order.</div>}
          {vendorSuppliers.map(sup => {
            const rows = buyLines.filter(l => l.supplier === sup);
            const total = rows.reduce((t, l) => t + l.cost, 0);
            const v = vendorFor(sup);
            const done = raised[sup];
            return (
              <div key={sup} style={{ border: `1px solid ${T.bd}`, borderRadius: 10, padding: 12, marginBottom: 10, background: 'rgba(255,255,255,0.02)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 700, color: T.tx }}>{sup}</div>
                    <div style={{ fontSize: 10, color: vendors === null ? T.tx3 : v ? T.gr : T.yl, marginTop: 2 }}>
                      {vendors === null ? 'Checking vendor list…' : v ? `Vendor on file${v.phone ? ` · ${v.phone}` : ''}` : 'Not on the vendor list yet — add the phone in the form'}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                    {!done && <button type="button" className="touch44" onClick={() => setInhouseFor(sup, true)} title="Work done by us — no PO" style={{ border: 'none', background: 'none', color: T.tx3, fontSize: 10, cursor: 'pointer', padding: '6px 8px', minHeight: 36 }}>Mark in-house</button>}
                    {done
                      ? <span style={{ fontSize: 11, fontWeight: 700, color: T.gr, whiteSpace: 'nowrap' }}>PO #{done} drafted</span>
                      : <button onClick={() => setOpenFor(sup)} disabled={vendors === null} style={{ ...S.btnPrimary, minHeight: 36, whiteSpace: 'nowrap', opacity: vendors === null ? 0.5 : 1 }}>Create draft PO</button>}
                  </div>
                </div>
                {rows.map(l => (
                  <div key={l.key} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '4px 8px', fontSize: 11, padding: '4px 0', borderTop: `1px solid ${T.bd}` }}>
                    <span style={{ color: T.tx, minWidth: 0, flex: '1 1 140px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{l.sub}{l.materialCode && <span style={{ color: T.tx3, fontFamily: T.mono }}> · {l.materialCode}</span>}<span style={{ color: T.tx3 }}> ({l.component})</span></span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginLeft: 'auto' }}>
                      {!done && <input aria-label={`Buffer ${l.unit} for ${l.sub}`} inputMode="decimal" placeholder="+ buffer" value={buffer[l.key] ?? ''} onKeyDown={e => numericKeyDown(e)}
                        onChange={e => setBuffer(b => ({ ...b, [l.key]: e.target.value.replace(/[^0-9.]/g, '') }))}
                        style={{ ...S.fInput, width: 84, fontSize: 12, padding: '4px 8px', textAlign: 'right' }} />}
                      <div style={{ fontFamily: T.mono, color: T.tx2, whiteSpace: 'nowrap', textAlign: 'right' }}>
                        {qty(l.totalQty)} {l.unit} × {money(l.rate)}
                        {l.extra > 0 && <div style={{ fontSize: 10, color: T.ac2 }}>{qty(l.planQty)} for {pieces} pcs + {qty(l.extra)} buffer</div>}
                      </div>
                    </div>
                    {l.parts.length > 1 && <div style={{ width: '100%', fontSize: 10, color: T.tx3, textAlign: 'right', fontFamily: T.mono }}>{l.parts.map(p => `${p.component} ${qty(p.totalQty)}`.trim()).join(' + ')}</div>}
                    {!done && <VendorSwitch suppliers={product.components[l.parts[0].ci]?.subs[l.parts[0].si]?.suppliers ?? []} onPick={k => onPickSupplier(vendorPicks(l, product.components, k))} />}
                  </div>
                ))}
                <div style={{ display: 'flex', justifyContent: 'flex-end', fontSize: 11, fontFamily: T.mono, color: T.tx2, paddingTop: 6, borderTop: `1px solid ${T.bd}` }}>{money(total)}</div>
              </div>
            );
          })}
          {jobSuppliers.length > 0 && (
            <div style={{ marginTop: 14 }}>
              <div style={{ ...S.fLabel, marginBottom: 6 }}>Jobwork · no PO — raise these as job work orders</div>
              {jobSuppliers.map(sup => (
                <div key={sup} style={{ border: `1px dashed ${T.bd}`, borderRadius: 10, padding: '8px 12px', marginBottom: 8, fontSize: 12, fontWeight: 600, color: T.tx2 }}>
                  {sup} <span style={{ fontSize: 10, color: T.tx3, fontWeight: 400 }}>· {lines.filter(l => l.supplier === sup && kindOf(l) === 'jobwork').map(l => `${l.sub} ${qty(l.planQty)} ${l.unit} × ${money(l.rate)}`).join(', ')}</span>
                </div>
              ))}
            </div>
          )}
          {inhouseSuppliers.length > 0 && (
            <div style={{ marginTop: 14 }}>
              <div style={{ ...S.fLabel, marginBottom: 6 }}>In-house · no PO</div>
              {inhouseSuppliers.map(sup => {
                const rows = lines.filter(l => l.supplier === sup);
                return (
                  <div key={sup} style={{ border: `1px dashed ${T.bd}`, borderRadius: 10, padding: '8px 12px', marginBottom: 8, opacity: 0.85 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <span style={{ fontSize: 12, fontWeight: 600, color: T.tx2 }}>{sup} <span style={{ fontSize: 10, color: T.tx3, fontWeight: 400 }}>· {rows.map(l => l.sub).join(', ')}</span></span>
                      <button type="button" className="touch44" onClick={() => setInhouseFor(sup, false)} style={{ border: 'none', background: 'none', color: T.ac2, fontSize: 10, cursor: 'pointer', padding: '6px 8px', minHeight: 36, whiteSpace: 'nowrap' }}>Needs a PO</button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
        <div style={{ padding: '12px 18px', borderTop: `1px solid ${T.bd}`, display: 'flex', justifyContent: 'flex-end', flexShrink: 0 }}>
          <button onClick={onClose} style={{ ...S.btnGhost, minHeight: 44 }}>Done</button>
        </div>
      </div>
      {openFor && (
        <Suspense fallback={null}>
          <POForm editing={null} prefill={prefillFor(openFor)} addToast={addToast} onClose={() => setOpenFor(null)}
            onSaved={r => { setRaised(prev => ({ ...prev, [openFor]: r.po_number })); addToast(`PO #${r.po_number} drafted for ${openFor}`, 'success'); setOpenFor(null); }} />
        </Suspense>
      )}
    </div>,
    document.body,
  );
}
