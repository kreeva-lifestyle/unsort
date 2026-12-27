// Suppliers for ONE sub-component: several suppliers, each with its own
// material code and rate; the radio picks which one PRICES the sheet (the
// others stay as alternates the purchase plan can fall back to by hand).
// House modal contract: portal, modal-inner, body scroll lock, full reset on
// close (state is a working copy — Cancel discards, Done commits).
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { T, S } from '../../../lib/theme';
import { numericKeyDown } from '../../../lib/numericInput';
import { CostingSupplier, blankSupplier, num, cheaperAlt, money } from './costingModel';
import SuggestInput from '../../ui/SuggestInput';
import { useModalLock } from '../../../hooks/useModalLock';
import { useBackClose } from '../../../hooks/useBackClose';
import { useContactSuppliers, key } from './useContactSuppliers';
import { sameSupplier } from '../../purchaseorders/costingSuggest';

export default function SupplierModal({ subName, suppliers, known, onDone, onClose }: {
  subName: string;
  suppliers: CostingSupplier[];
  known: { name: string; materialCode: string; rate: number | string }[];
  onDone: (next: CostingSupplier[]) => void;
  onClose: () => void;
}) {
  const [rows, setRows] = useState<CostingSupplier[]>(() =>
    suppliers.length ? suppliers.map(s => ({ ...s })) : [blankSupplier()]);
  const [error, setError] = useState('');
  // Names come from Contacts (and the in-house list), spelled as there — never a new spelling typed here.
  const contacts = useContactSuppliers();

  useModalLock();
  // Device Back = Cancel: the working copy is discarded, the line sheet stays.
  useBackClose(true, onClose);

  const patch = (i: number, p: Partial<CostingSupplier>) =>
    setRows(prev => prev.map((r, j) => (j === i ? { ...r, ...p } : r)));
  // TAPPING a known supplier from the suggestions fills the name only. The
  // material code is NEVER pre-filled (owner's rule: it is per design, so
  // every auto-suggest leaves it blank), and neither is the rate (rates
  // change; a stale one once silently priced the sheet).
  const pickName = (i: number, name: string) =>
    setRows(prev => prev.map((r, j) => (j === i ? { ...r, name } : r)));
  const select = (i: number) =>
    setRows(prev => prev.map((r, j) => ({ ...r, selected: j === i })));
  const remove = (i: number) =>
    setRows(prev => {
      const next = prev.filter((_, j) => j !== i);
      // The selected supplier must survive a delete — fall to the first row.
      if (next.length && !next.some(r => r.selected)) next[0] = { ...next[0], selected: true };
      return next.length ? next : [blankSupplier()];
    });

  const done = () => {
    const kept = rows.filter(r => r.name.trim() || r.materialCode.trim() || String(r.rate).trim());
    if (kept.length === 0) { setError('Add at least one supplier'); return; }
    const sel = kept.find(r => r.selected) ?? kept[0];
    if (!sel.name.trim()) { setError('The selected supplier needs a name'); return; }
    if (!(num(sel.rate) > 0)) { setError('The selected supplier needs a rate above 0'); return; }
    // An old spelling ("sample trims") becomes the Contacts name ("Sample") when it is plainly that supplier.
    const byKey = new Map((contacts ?? []).map(n => [key(n), n]));
    for (const r of kept) if (r.name.trim() && !byKey.has(key(r.name))) { const hit = contacts?.find(n => sameSupplier(n, r.name)); if (hit) byKey.set(key(r.name), hit); }
    const unknown = contacts ? kept.filter(r => r.name.trim() && !byKey.has(key(r.name))).map(r => r.name.trim()) : [];
    if (unknown.length) { setError(`${unknown.join(', ')} ${unknown.length === 1 ? 'is' : 'are'} not in Contacts — pick a supplier from the list, or add them in Contacts first`); return; }
    onDone(kept.map(r => ({ ...r, name: byKey.get(key(r.name)) ?? r.name, selected: r === sel })));
  };

  return createPortal(
    <div style={S.modalOverlay}>
      <div className="modal-inner" style={{ ...S.modalBox, width: 560 }} onClick={e => e.stopPropagation()}>
        <div style={S.modalHead}>
          <div style={S.modalTitle}>Suppliers — {subName || 'sub component'}</div>
          <button type="button" onClick={onClose} style={S.modalClose} aria-label="Close">&#215;</button>
        </div>
        <div style={{ padding: '14px 18px', overflowY: 'auto' }}>
          <div style={{ fontSize: 10.5, color: T.tx3, marginBottom: 10, lineHeight: 1.5 }}>
            The ticked supplier is the <b style={{ color: T.tx2 }}>PRIMARY</b> — its rate prices the product costing. The others are alternates, each with its own material code.
          </div>
          {rows.map((r, i) => {
            const rates = rows.map(x => ({ x, r: num(x.rate) })).filter(v => v.r > 0 && v.x.name.trim());
            const minRate = rates.length ? Math.min(...rates.map(v => v.r)) : 0;
            const isCheapest = num(r.rate) > 0 && num(r.rate) === minRate && rates.length > 1 && !!r.name.trim();
            // Two lines per supplier, not one: a single row squeezed 6 cells
            // into a phone-width modal and cut names to "Arvachin…". Line 1 is
            // the radio + FULL name + remove; line 2 code + rate + chip.
            return (
            <div key={i} style={{ border: `1px solid ${T.bd}`, borderRadius: 8, padding: 8, marginBottom: 8, background: 'rgba(255,255,255,0.015)' }}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 6 }}>
                <input type="radio" name="sel-supplier" checked={!!r.selected} onChange={() => select(i)}
                  aria-label="Use this supplier's rate" style={{ width: 18, height: 18, flexShrink: 0 }} />
                <SuggestInput value={r.name} onChange={v => patch(i, { name: v })} onPick={v => pickName(i, v)}
                  options={contacts ?? known.map(k => k.name)} placeholder="Supplier from Contacts" style={{ ...S.fInput, flex: 1, minWidth: 0 }} />
                <span onClick={() => remove(i)} aria-label="Remove supplier"
                  style={{ cursor: 'pointer', color: T.re, fontSize: 16, lineHeight: 1, padding: '10px 8px' }}>&#215;</span>
              </div>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center', paddingLeft: 26 }}>
                <input value={r.materialCode} onChange={e => patch(i, { materialCode: e.target.value })} placeholder="Material code"
                  style={{ ...S.fInput, flex: 1.4, minWidth: 0, fontFamily: T.mono }} />
                <input value={r.rate} onChange={e => patch(i, { rate: e.target.value })} onKeyDown={e => numericKeyDown(e)}
                  type="number" min="0" inputMode="decimal" placeholder="Rate"
                  style={{ ...S.fInput, flex: 1, minWidth: 64, ...(num(r.rate) > 0 ? {} : { border: '1px solid rgba(239,68,68,.55)' }) }} />
                {isCheapest && <span style={{ fontSize: 8.5, fontWeight: 700, color: T.gr, border: '1px solid oklch(0.72 0.19 145 / .3)', borderRadius: 4, padding: '2px 5px', whiteSpace: 'nowrap' }}>CHEAPEST</span>}
              </div>
            </div>
            );
          })}
          <button onClick={() => setRows(prev => [...prev, { ...blankSupplier(), selected: false }])}
            style={{ ...S.btnGhost, ...S.btnSm, minHeight: 32 }}>+ Add supplier</button>
          {(() => {
            // Recommend, never decide: if the primary is not the cheapest,
            // say exactly who is and by how much - switching stays one tap
            // on the radio, the owner's call (quality and terms matter too).
            const alt = cheaperAlt({ name: '', qty: '1', unit: '', suppliers: rows });
            return alt ? (
              <div style={{ background: 'oklch(0.78 0.18 75 / .06)', border: '1px solid oklch(0.78 0.18 75 / .25)', borderRadius: 6, padding: '8px 10px', fontSize: 11, color: T.yl, marginTop: 10, lineHeight: 1.5 }}>
                Tip: {alt.name} offers this at {money(alt.rate)} — {money(alt.saving)} cheaper than your primary. Tick them to switch, or keep your primary if their quality or terms are better.
              </div>
            ) : null;
          })()}
          {error && (
            <div style={{ background: 'rgba(239,68,68,.08)', border: '1px solid rgba(239,68,68,.2)', borderRadius: 6, padding: '8px 10px', fontSize: 11, color: T.re, marginTop: 10 }}>{error}</div>
          )}
          <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
            <button onClick={onClose} style={{ ...S.btnGhost, flex: 1, minHeight: 44 }}>Cancel</button>
            <button onClick={done} style={{ ...S.btnPrimary, flex: 1, minHeight: 44 }}>Done</button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
