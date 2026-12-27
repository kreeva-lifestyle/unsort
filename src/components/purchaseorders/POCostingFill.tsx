// Under a new PO's items: what the design's costing sheet buys from this
// vendor (costingSuggest), ready to add with one tap — name, fabric code, what
// it is for, quantity (per piece × "For how many pcs"), unit and rate. Owner,
// 27 Dec 2026. Nothing is added by itself. A line already on the order (same
// design, same fabric — Lining, Inner and Micro count as one — and code) is
// marked so. With no vendor, or one the sheet does not buy from, it says who
// the sheet buys from. Quantities are left for the user when the order has
// more than one design, since its piece count is for all of them together.
// The same cloth for two parts is one offer with both parts (costingSuggest);
// when the sheet's rates for them differ, the offer names the others to check.
// On screen it is the "Costing Module" (owner, 27 Dec 2026: "Rename from costing sheet to Costing Module").
import { useEffect, useState } from 'react';
import { T, S, alpha } from '../../lib/theme';
import { fmtQty } from './poStats';
import { skuKey } from './poSkuHistory';
import { fabricKey } from './fabricSynonyms';
import { roundUp } from './roundUp';
import { costingFor, costingOffers, costingSuppliers, type CostingOffer, type CostingSheetLines } from './costingSuggest';
import type { FormItem } from './POItemRows';
import type { PurchaseOrderType } from '../../types/database';

export default function POCostingFill({ sku, items, vendor, poType, pieces, designs, onFill, onAdd }: {
  sku: string; items: FormItem[]; vendor: { name: string }; poType: PurchaseOrderType | '';
  /** "For how many pcs" ('' on a lump sum) and how many designs the order carries. */
  pieces: string; designs: number;
  onFill: (i: number, patch: Partial<FormItem>) => void;
  onAdd: (patch: Partial<FormItem>) => void;
}) {
  const [sheet, setSheet] = useState<CostingSheetLines | null>(null);
  useEffect(() => { let alive = true; setSheet(null); void costingFor(sku).then(s => { if (alive) setSheet(s); }); return () => { alive = false; }; }, [sku]);
  if (!sheet) return null;
  const offers = costingOffers(sheet, vendor.name, poType);
  const pcs = designs === 1 ? Math.floor(Number(pieces) || 0) : 0;
  // Bought in whole numbers: 255.7 m is 256 m, with 0.3 m as buffer (roundUp).
  const qtyOf = (o: CostingOffer) => (pcs > 0 && o.perPc > 0 ? roundUp(o.perPc * pcs) : null);
  const mine = items.filter(it => skuKey(it.sku) === skuKey(sku));
  const onOrder = (o: CostingOffer) => mine.some(it => fabricKey(it.item_name) === fabricKey(o.name) && it.fabric_code.trim().toUpperCase() === o.code.toUpperCase());
  const open = offers.filter(o => !onOrder(o));
  const add = (list: CostingOffer[]) => {
    let free = items.findIndex(it => skuKey(it.sku) === skuKey(sku) && !it.item_name.trim() && !it.quantity.trim());
    for (const o of list) {
      const q = qtyOf(o);
      const patch: Partial<FormItem> = { sku: mine[0]?.sku || sheet.sku, item_name: o.name, fabric_code: o.code, component: o.component, unit: o.unit, rate: o.rate > 0 ? String(o.rate) : '', quantity: q === null ? '' : String(q.qty), buffer: q?.extra ?? 0 };
      if (free >= 0) { onFill(free, patch); free = -1; } else onAdd(patch);
    }
  };
  if (!offers.length) {
    const from = costingSuppliers(sheet, poType);
    if (!from.length) return null;
    return <div style={{ fontSize: 11, color: T.tx3, lineHeight: 1.5 }}>Costing Module: {sheet.sku} buys {poType || 'these'} from {from.join(', ')}{vendor.name.trim() ? ` — not from ${vendor.name.trim()}` : ''}.</div>;
  }
  return (
    <div style={{ border: `1px solid ${alpha(T.ac, 0.25)}`, background: alpha(T.ac, 0.05), borderRadius: T.rLg, padding: '10px 12px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ fontSize: 12, fontWeight: 600, color: T.tx, minWidth: 0 }}>From Costing Module · {sheet.sku} · {vendor.name.trim()}</div>
        {open.length > 1 && <button type="button" onClick={() => add(open)} style={{ ...S.btnGhost, minHeight: 44, fontSize: 13 }}>Add all {open.length}</button>}
      </div>
      {pcs === 0 && <div style={{ fontSize: 11, color: T.tx3, marginTop: 4 }}>{designs > 1 ? 'This order has more than one design — enter each quantity yourself.' : 'Enter "For how many pcs" to get the quantities.'}</div>}
      {offers.map(o => {
        const q = qtyOf(o), done = onOrder(o);
        return (
          <div key={o.key} style={{ display: 'flex', alignItems: 'center', gap: 10, borderTop: `1px solid ${T.bd}`, padding: '8px 0', marginTop: 6 }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13, fontWeight: 600, color: T.tx, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{o.name}{o.code && <span style={{ color: T.tx2, fontWeight: 400 }}> · {o.code}</span>}</div>
              <div style={{ fontSize: 11, color: T.tx3, marginTop: 2, fontFamily: T.mono }}>
                {o.component && <span style={{ fontFamily: T.sans }}>for {o.component} · </span>}{fmtQty(o.perPc)} {o.unit}/pc{q !== null ? ` × ${pcs} = ${fmtQty(q.qty)} ${o.unit}${q.extra > 0 ? ` (+${fmtQty(q.extra)} buffer)` : ''}` : ''}{o.rate > 0 ? ` @ ₹${fmtQty(o.rate)}` : ''}
              </div>
              {o.otherRates && <div style={{ fontSize: 11, color: T.yl, marginTop: 2, lineHeight: 1.4 }}>Costing Module also has {o.otherRates} — check the rate</div>}
            </div>
            {done ? <span style={{ fontSize: 11, color: T.gr, whiteSpace: 'nowrap' }}>On the order</span>
              : <button type="button" onClick={() => add([o])} aria-label={`Add ${o.name} from the Costing Module`} style={{ ...S.btnPrimary, minHeight: 44, fontSize: 13, whiteSpace: 'nowrap' }}>Add</button>}
          </div>
        );
      })}
    </div>
  );
}
