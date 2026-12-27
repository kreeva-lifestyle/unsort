// What the design's costing sheet says this vendor supplies (owner, 27 Dec
// 2026: "we know its supplier in product costing; while raising a PO with the
// SKU, supplier and pieces, auto suggest its fabric, meter, fabric code and
// everything"). For one design: every costing line labelled like the order
// (Fabric on a fabric order, Material on a material order; a line with no
// label counts as fabric when it is by the metre/yard, Jobwork never) where
// this vendor is one of the line's suppliers — with that supplier's own
// material code and rate. The same cloth for two parts is one line for both,
// with both parts ticked (owner, 27 Dec 2026: "If the name is same and so is
// the fabric code for both component blouse and lehenga, then add them both at
// once and auto select lehenga and blouse"): same name — Lining, Inner and Micro
// count as one — same code and unit, whatever rate the sheet gives each part. A
// PO line has one rate: the sheet's for the part that takes the most, and the
// others are named beside it to check. One read per design, kept for the session.
import { supabase } from '../../lib/supabase';
import { num, type CostingComponent } from '../minis/costing/costingModel';
import { cleanComponent } from './POComponentField';
import { skuKey } from './poSkuHistory';
import { fabricKey } from './fabricSynonyms';
import type { PurchaseOrderType } from '../../types/database';

/** `otherRates`: when the sheet gives the parts different rates, the ones not used ("₹56 for BLOUSE"); '' otherwise. */
export interface CostingOffer { key: string; name: string; code: string; unit: string; rate: number; perPc: number; component: string; kind: 'fabric' | 'material'; otherRates: string }
export interface CostingSheetLines { sku: string; components: CostingComponent[] }

const who = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');
const words = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
/** One supplier spelled two ways: the same letters, or the same first word with each later word of the shorter name
 *  starting the longer one's ("sample trims" = "Sample", "demo exp." = "Demo Exports"; never "Alpha Tex" = "Alpha Silks"). */
export function sameSupplier(a: string, b: string): boolean {
  if (who(a) && who(a) === who(b)) return true;
  const [x, y] = [words(a), words(b)].sort((p, q) => p.length - q.length);
  if (!x.length || x[0] !== y[0] || x[0].length < 4) return false;
  return x.every((w, i) => y[i].startsWith(w));
}
const METRE = new Set(['METER', 'METRE', 'MTR', 'YARD']);
/** Costing units in the PO form's words: "Pcs" is a Piece there. */
const poUnit = (u: string) => (/^pcs?$/i.test(u.trim()) ? 'Piece' : u.trim());

const cache = new Map<string, Promise<CostingSheetLines | null>>();
/** The design's costing sheet, or null when it has none (or the read failed — the form works without it). */
export function costingFor(sku: string): Promise<CostingSheetLines | null> {
  const k = skuKey(sku);
  if (!cache.has(k)) {
    cache.set(k, (async () => {
      const { data, error } = await supabase.from('costing_products').select('sku, components').ilike('sku', sku.trim()).limit(5);
      if (error) { cache.delete(k); return null; }
      const row = (data ?? []).find(r => skuKey(r.sku) === k);
      return row ? { sku: row.sku, components: (row.components ?? []) as CostingComponent[] } : null;
    })());
  }
  return cache.get(k)!;
}

/** The sheet's suppliers that sell something of this kind — for "the costing buys this from …". */
export function costingSuppliers(sheet: CostingSheetLines, poType: PurchaseOrderType | ''): string[] {
  const names = new Map<string, string>();
  for (const c of sheet.components) for (const s of c.subs) {
    if (!fits(s.kind, s.unit, poType)) continue;
    for (const x of s.suppliers) if (x.name.trim()) names.set(who(x.name), x.name.trim());
  }
  return [...names.values()];
}

function fits(kind: string | undefined, unit: string, poType: PurchaseOrderType | ''): kind is 'fabric' | 'material' | undefined {
  const k = kind ?? (METRE.has(unit.trim().toUpperCase()) ? 'fabric' : 'material');
  return k !== 'jobwork' && (!poType || k === poType);
}

export function costingOffers(sheet: CostingSheetLines, vendorName: string, poType: PurchaseOrderType | ''): CostingOffer[] {
  if (!who(vendorName)) return [];
  type Part = { component: string; rate: number; perPc: number };
  const groups = new Map<string, { offer: CostingOffer; parts: Part[] }>();
  for (const c of sheet.components) for (const s of c.subs) {
    if (!s.name.trim() || !fits(s.kind, s.unit, poType)) continue;
    const sup = s.suppliers.find(x => sameSupplier(x.name, vendorName));
    if (!sup) continue;
    const kind = s.kind === 'fabric' || s.kind === 'material' ? s.kind : METRE.has(s.unit.trim().toUpperCase()) ? 'fabric' : 'material';
    const o = { name: s.name.trim(), code: sup.materialCode.trim(), unit: poUnit(s.unit), rate: num(sup.rate) };
    const key = JSON.stringify([fabricKey(o.name), o.code.toUpperCase(), o.unit.toUpperCase()]);
    const part: Part = { component: cleanComponent(c.name), rate: o.rate, perPc: num(s.qty) };
    const had = groups.get(key);
    if (had) {
      had.parts.push(part);
      had.offer.perPc = Math.round((had.offer.perPc + part.perPc) * 1000) / 1000;
      had.offer.component = cleanComponent(`${had.offer.component}, ${c.name}`);
    } else groups.set(key, { offer: { key, ...o, perPc: part.perPc, component: part.component, kind, otherRates: '' }, parts: [part] });
  }
  return [...groups.values()].map(({ offer, parts }) => {
    const top = parts.reduce((a, b) => (b.perPc > a.perPc ? b : a));
    const others = parts.filter(p => p.rate !== top.rate);
    return { ...offer, rate: top.rate, otherRates: others.map(p => `₹${p.rate} for ${p.component}`).join(', ') };
  });
}
