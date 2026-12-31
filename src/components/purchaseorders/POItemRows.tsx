// The item cards of the PO form (split out of POForm so that file stops
// growing). One CARD per item — the costing-editor pattern the owner
// approved: a fixed structure that never free-wraps at phone width.
// Fabric POs get a "Fabric code" box next to the item name (compulsory,
// checked again by the RPC), offering codes used on earlier POs as you type,
// and "Fabric is for" (POComponentField): the part of the design it is for.
// A code ordered before fills the line from that order, or offers the
// design's earlier fabrics for one tap (POSkuHistory). Under the rate box:
// this vendor's last price for the line's fabric, for one tap (POLastRate) —
// on a material order, the last price of that SKU's item from any vendor
// (owner, 27 Dec 2026).
// Under the items: what Inventory and Spare Parts hold of each design on the
// order, as on the embroidery job form (owner, 21 Dec 2026).
// Each card is drawn by POItemCard (the phone design, 27 Dec 2026); the
// design's costing-sheet offer sits in its first card, under the SKU.
// Design touches (owner, 27 Dec 2026, "Build those 4 design touches"): each
// "In stock" panel is one line that opens on a tap, and a lump-sum order's
// finished lines fold into a short list once scrolled past (POItemsShort).
import { useState, useEffect, useRef, type RefObject } from 'react';
import { supabase } from '../../lib/supabase';
import { T } from '../../lib/theme';
import { logSwallowed } from '../../lib/errorLogger';
import ItemNameChips, { useRecentItemNames } from './ItemNameChips';
import POComponentField, { cleanComponent } from './POComponentField';
import { touchedRow, partOptional } from './poFormSave';
import POSkuHistory from './POSkuHistory';
import { skuKey, type SkuFabric } from './poSkuHistory';
import { lineFrom, unfill, fillStands, type FillMark } from './poSkuFill';
import { LastRateOffer } from './POLastRate';
import { useVendorLastRates, lastRateFor, useSkuLastRates, lastRateForItem } from './poLastRate';
import SkuStockPanel from '../jobwork/SkuStockPanel';
import POCostingFill from './POCostingFill';
import POItemCard from './POItemCard';
import POItemsShort from './POItemsShort';
import { useFoldWhenPast } from './usePoFold';
import { card } from './poFormStyle';
import { rowProblems, type RowProblems } from './poProblems';
import type { PurchaseOrderType } from '../../types/database';

/** `id` / `received` / `ordered`: an existing line on a revision — it keeps its id, and a cut stops at what arrived on it.
 *  `buffer`: the part of the quantity ordered as buffer over the costing plan (set in Raise POs, kept on edits).
 *  `component`: what a fabric line is for ("LEHENGA, BLOUSE"); `hadPart`: an existing line came with one (a revision may not blank it).
 *  `filled`: what a tap on an earlier order's fabric wrote on this line (poSkuFill), so Clear can take exactly that back.
 *  `uid`: the card's own key — removing a line must not hand its look-up and state to the next one. */
export type FormItem = { uid?: string; id?: string; received?: number; ordered?: number; buffer?: number; hadPart?: boolean; filled?: FillMark; sku: string; item_name: string; fabric_code: string; component: string; quantity: string; unit: string; rate: string };
// The quantity starts empty: over a pre-filled "1", typing 50 gave 150.
let uidSeq = 0;
export const blankItem = (): FormItem => ({ uid: `line${++uidSeq}`, sku: '', item_name: '', fabric_code: '', component: '', quantity: '', unit: '', rate: '' });

type Vendor = { id: string | null; name: string; phone: string };

export default function POItemRows({ items, poType, forPieces, lumpSum, amend, tried, problems, vendor, beforePo, onVendor, onType, onChange, onRemove, onAdd, scrollRoot, startFolded }: {
  items: FormItem[];
  /** The form's scroll box, and whether finished lump-sum lines start folded (an order opened, copied or raised). */
  scrollRoot: RefObject<HTMLDivElement | null>; startFolded: boolean;
  poType: PurchaseOrderType | '';
  forPieces: string;
  /** Priced as a whole: no piece count, so last time's quantity is offered as it was. */
  lumpSum: boolean;
  /** A revision: a line already on the order without "Fabric is for" may stay so (older orders have none). */
  amend: boolean;
  /** Save was tried and refused: what is still missing shows red. */
  tried: boolean;
  /** What a save would refuse on each card, once a save was tried (poProblems); empty otherwise. */
  problems: RowProblems[];
  /** The form's vendor and type: a line filled from an earlier order also picks these when they are still empty. */
  vendor: Vendor; onVendor: (v: Vendor) => void; onType: (t: PurchaseOrderType | '') => void;
  /** The order being edited or revised: the last price comes from the orders raised before it. */
  beforePo?: string | null;
  onChange: (i: number, patch: Partial<FormItem>) => void;
  onRemove: (i: number) => void;
  /** A new line — blank, or already holding another fabric of the same design. */
  onAdd: (patch?: Partial<FormItem>) => void;
}) {
  const fabric = poType === 'fabric', material = poType === 'material';
  const skuRequired = fabric || material;
  // One read: every earlier name of this type for the name box's list, the newest 5 for the chips.
  const itemNames = useRecentItemNames(poType, 300), recentNames = itemNames.slice(0, 5);
  const designs = [...new Set(items.map(x => x.sku.trim().toUpperCase()).filter(k => k.length >= 3))];
  // A material line's last price is its design's, from any vendor; every other line's is this vendor's.
  const lastRates = useVendorLastRates(material ? { id: null, name: '' } : vendor, beforePo);
  const skuRates = useSkuLastRates(material ? designs : [], beforePo);
  // A tap on an earlier order's fabric fills the line — and, only while they are still empty, the form's type and
  // vendor (the row tapped showed that vendor's name; never one switched off in Contacts). An order without a contact
  // gives the name alone: the save asks for the rest.
  const fill = (i: number, f: SkuFabric) => {
    const setsVendor = !vendor.id && !vendor.name.trim() && !!f.vendor_name.trim() && f.vendor_active !== false;
    onChange(i, lineFrom(f, items[i], { ...(poType ? {} : { type: f.po_type }), ...(setsVendor ? { vendor: f.vendor_id ?? f.vendor_name } : {}) }));
    if (!poType) onType(f.po_type);
    if (setsVendor) onVendor({ id: f.vendor_id, name: f.vendor_name, phone: f.vendor_id ? f.vendor_phone ?? '' : '' });
  };
  // Clear (`all`), or the code now names another design: what the tap wrote goes, and with it the vendor and the
  // type the same tap chose — unless another line has been built on them since (more than a code typed on it).
  const builtOn = (x: FormItem) => !!(x.id || x.item_name.trim() || x.fabric_code.trim() || x.component.trim() || x.quantity.trim() || x.rate.trim());
  const takeBack = (i: number, all: boolean, more: Partial<FormItem> = {}) => {
    const it = items[i], m = it.filled, undo = unfill(it, all);
    const back = !!m && (all || fillStands(it)) && !items.some((x, j) => j !== i && builtOn(x));
    const dropType = back && !!m?.type && poType === m.type;
    if (undo.unit === '' && fabric && !dropType) undo.unit = 'Meter'; // the form stays a fabric order: fabric is bought by the meter
    onChange(i, { ...undo, ...more });
    if (dropType) onType('');
    if (back && m?.vendor && (vendor.id ?? vendor.name) === m.vendor) onVendor({ id: null, name: '', phone: '' });
  };
  const changeSku = (i: number, v: string) => (items[i].filled && skuKey(v) !== items[i].filled.key ? takeBack(i, false, { sku: v }) : onChange(i, { sku: v }));
  // Previously used fabric codes, fetched once the first time the form is a
  // fabric PO (never on a job-work form). Best-effort: without the list the
  // box is still a plain text field.
  const [codes, setCodes] = useState<string[] | null>(null);
  useEffect(() => {
    if (!fabric || codes !== null) return;
    let alive = true;
    supabase.rpc('po_fabric_codes').then(({ data, error }) => {
      if (!alive) return;
      if (error) { logSwallowed('PO fabric code suggestions', error); setCodes([]); return; }
      setCodes(((data as string[] | null) || []).filter(Boolean));
    });
    return () => { alive = false; };
  }, [fabric, codes]);

  // A lump-sum order's lines, once every one a save would take is finished, fold into a short list (never on a revision).
  const lines = items.filter(it => touchedRow(it, fabric));
  const done = lumpSum && !amend && !!poType && lines.length > 0 && items.every(it => Object.keys(rowProblems(it, poType, amend)).length === 0);
  const wrapRef = useRef<HTMLDivElement>(null);
  const fold = useFoldWhenPast(wrapRef, scrollRoot, done, startFolded);
  // The design's costing-sheet offer goes in the first card of that design (same key as the list above).
  const firstOf = new Map<string, number>();
  items.forEach((x, i) => { const k = x.sku.trim().toUpperCase(); if (k.length >= 3 && !firstOf.has(k)) firstOf.set(k, i); });
  return (
    <>
      <div ref={wrapRef} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {fold.folded ? <POItemsShort lines={lines} onEdit={fold.open} /> : <>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {items.map((it, i) => {
          const k = it.sku.trim().toUpperCase();
          return (
            <POItemCard key={it.uid ?? i} it={it} i={i} fabric={fabric} skuRequired={skuRequired} forPieces={forPieces} codes={codes || []} names={itemNames} problems={problems[i] ?? {}}
              // A line with goods in stays (its balance is cancelled from the order instead).
              locked={items.length === 1 || !!it.received}
              onSku={v => changeSku(i, v)} onChange={patch => onChange(i, patch)} onRemove={() => onRemove(i)}
              costing={!amend && firstOf.get(k) === i ? <POCostingFill sku={k} items={items} vendor={vendor} poType={poType} pieces={lumpSum ? '' : forPieces} designs={designs.length} onFill={onChange} onAdd={onAdd} /> : null}
              history={<POSkuHistory row={it} rows={items} last={items.map(x => skuKey(x.sku)).lastIndexOf(skuKey(it.sku)) === i} vendor={vendor} poType={poType} pieces={forPieces} lumpSum={lumpSum}
                onFill={f => fill(i, f)} onAdd={f => onAdd({ sku: it.sku, ...lineFrom(f, { sku: it.sku, unit: '', component: '' }) })}
                onQty={(q, unit, extra) => onChange(i, { quantity: q, ...(unit ? { unit } : {}), ...(extra !== undefined ? { buffer: extra } : {}), ...(it.filled ? { filled: { ...it.filled, qty: q, qtyFor: forPieces } } : {}) })} onClear={() => takeBack(i, true)} />}
              chips={!it.item_name.trim() ? <ItemNameChips names={recentNames} onPick={n => onChange(i, { item_name: n })} /> : null}
              part={fabric ? <POComponentField sku={it.sku} value={it.component} onChange={v => onChange(i, { component: v })} missing={tried && touchedRow(it, true) && !cleanComponent(it.component) && !partOptional(it, amend)} /> : null}
              // The rate is per the earlier order's unit: a line with no unit yet takes that unit with it.
              lastRate={<LastRateOffer hit={material ? lastRateForItem(skuRates, it) : lastRateFor(lastRates, it)} scope={material ? 'design' : 'vendor'} rate={it.rate} onUse={h => onChange(i, { rate: String(h.rate), ...(!it.unit.trim() && h.unit ? { unit: h.unit } : {}) })} />} />
          );
        })}
      </div>
      <button type="button" onClick={() => onAdd()} style={{ minHeight: 48, borderRadius: 12, border: `1px dashed ${T.ac55}`, background: 'transparent', color: T.ac2, fontFamily: T.sans, fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>+ Add item</button>
      </>}
      </div>
      {designs.length > 0 && <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>{designs.map(k => <div key={k} style={{ ...card, padding: '6px 14px', gap: 0 }}><SkuStockPanel sku={k} foldable /></div>)}</div>}
    </>
  );
}
