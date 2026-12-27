// Fabric analysis — the numbers, pure (no React, no Supabase). Everything is
// in meters: lines bought in another unit are counted apart and said so.
// Rupees only where the order line carries a rate, and the share of meters
// that has one is always shown beside them.
import { unitOf } from '../poStats';
import { cleanName, alike, type Merge } from './fabricMerge';
import type { FabReceipt, FabLine } from './fabricData';

export type Period = '3' | '6' | '12' | 'all';
export const PERIODS: { key: Period; label: string }[] = [
  { key: '3', label: '3 months' }, { key: '6', label: '6 months' }, { key: '12', label: '12 months' }, { key: 'all', label: '2 years' },
];
export interface Tally { meters: number; rated: number; spend: number }
export interface RatePoint { itemId: string; po: number; date: string; supplier: string; rate: number; qty: number }
export interface FabricStat extends Tally {
  key: string; label: string; months: Map<string, number>; suppliers: Map<string, Tally>;
  skus: Map<string, number>; shades: Map<string, number>; parts: Map<string, number>; points: RatePoint[];
}
export interface SupplierStat extends Tally {
  key: string; name: string; fabrics: Map<string, Tally>; months: Map<string, number>;
  ordered: number; received: number; leadDays: number | null; leadOrders: number; handTyped: boolean;
}
export interface Analysis extends Tally {
  months: string[]; perMonth: number; otherUnits: { unit: string; qty: number }[];
  fabrics: FabricStat[]; suppliers: SupplierStat[]; byMonth: Map<string, Map<string, number>>;
  lines: number; ratedLines: number; noPart: number; nonDesign: { sku: string; meters: number }[];
  codes: { name: string; meters: number }[]; handTypedPos: number;
  /** Supplier names counted as one ("Sample Fabrics" into "Sample Fabric"). */
  supplierJoins: { variant: string; into: string }[];
  /** A design's SKU as first typed ("JUTE LEHENGA"), by its key ("JUTELEHENGA"). */
  skuLabel: Map<string, string>;
}

const DESIGN = /^[A-Z]{1,6}-?\d{1,6}[A-Z]?$/;
export const skuKey = (s: string) => s.toUpperCase().replace(/\s+/g, '');
const add = <K,>(m: Map<K, number>, k: K, v: number) => m.set(k, (m.get(k) ?? 0) + v);
const tallyIn = (m: Map<string, Tally>, k: string, qty: number, rate: number | null) => {
  const t = m.get(k) ?? { meters: 0, rated: 0, spend: 0 };
  t.meters += qty; if (rate !== null) { t.rated += qty; t.spend += qty * rate; }
  m.set(k, t);
};
const r1 = (x: number) => Math.round(x * 10) / 10;

/** The first day of the window: this month and the months before it. */
export function periodStart(p: Period, today = new Date()): string {
  const back = p === 'all' ? 24 : Number(p);
  const d = new Date(today.getFullYear(), today.getMonth() - (back - 1), 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
}
const monthsFrom = (first: string, last: string) => {
  const out: string[] = [];
  let [y, m] = first.split('-').map(Number);
  const [ly, lm] = last.split('-').map(Number);
  while (y < ly || (y === ly && m <= lm)) { out.push(`${y}-${String(m).padStart(2, '0')}`); m++; if (m > 12) { m = 1; y++; } }
  return out;
};

/** A supplier is its contact. A name typed by hand joins the contact it matches, and two
 *  spellings of one supplier ("Sample Fabric" / "Sample Fabrics", "A.B Tex" / "AB Tex") are one. */
export function supplierKeys(rows: { vendorId: string | null; vendor: string; date: string | null }[], keep: ReadonlySet<string> = new Set()) {
  const ent = new Map<string, { name: string; date: string; clean: string; uses: number }>();
  for (const r of rows) {
    const key = r.vendorId ?? `n:${cleanName(r.vendor)}`, cur = ent.get(key), date = r.date ?? '';
    if (!cur) ent.set(key, { name: r.vendor || 'No supplier', date, clean: cleanName(r.vendor), uses: 1 });
    else { cur.uses++; if (date > cur.date && r.vendor) { cur.date = date; cur.name = r.vendor; cur.clean = cleanName(r.vendor); } }
  }
  // A contact is the better name to keep; among typed names, the one used most.
  const keys = [...ent.keys()].sort((a, b) => Number(a.startsWith('n:')) - Number(b.startsWith('n:')) || ent.get(b)!.uses - ent.get(a)!.uses);
  const rep = new Map<string, string>();
  for (const k of keys) {
    const e = ent.get(k)!;
    const into = e.clean && !keep.has(e.clean) ? keys.find(o => rep.get(o) === o && !keep.has(ent.get(o)!.clean) && alike(ent.get(o)!.clean, e.clean)) : undefined;
    rep.set(k, into ?? k);
  }
  const keyOf = (r: { vendorId: string | null; vendor: string }) => rep.get(r.vendorId ?? `n:${cleanName(r.vendor)}`) ?? 'n:';
  const joins = keys.filter(k => rep.get(k) !== k).map(k => ({ variant: ent.get(k)!.name, into: ent.get(rep.get(k)!)!.name }));
  return { keyOf, nameOf: (k: string) => ent.get(k)?.name || 'No supplier', joins };
}

export function analyse(receipts: FabReceipt[], lines: FabLine[], merge: Merge, start: string, today = new Date(), keep: ReadonlySet<string> = new Set()): Analysis | null {
  const inP = receipts.filter(r => r.date >= start);
  const isM = (u: string) => unitOf(u) === 'm';
  const rows = inP.filter(r => isM(r.unit) && r.qty > 0);
  if (!rows.length) return null;
  const sup = supplierKeys([...receipts, ...lines.map(l => ({ ...l, date: l.poDate }))], keep);
  // Up to this month on the phone's own calendar (India), not UTC's.
  const months = monthsFrom(rows.reduce((a, r) => (r.date < a ? r.date : a), rows[0].date).slice(0, 7), `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`);
  const fabrics = new Map<string, FabricStat>(), suppliers = new Map<string, SupplierStat>(), byMonth = new Map<string, Map<string, number>>();
  const total: Tally = { meters: 0, rated: 0, spend: 0 };
  const points = new Map<string, RatePoint & { fam: string }>();
  const skus = new Map<string, number>(), codes = new Map<string, number>(), skuLabel = new Map<string, string>();
  let noPart = 0;
  for (const r of rows) {
    const fam = merge.familyOf(r.name), sk = sup.keyOf(r), month = r.date.slice(0, 7);
    const f = fabrics.get(fam) ?? { key: fam, label: merge.label(fam), meters: 0, rated: 0, spend: 0, months: new Map(), suppliers: new Map(), skus: new Map(), shades: new Map(), parts: new Map(), points: [] };
    f.meters += r.qty; if (r.rate !== null) { f.rated += r.qty; f.spend += r.qty * r.rate; }
    add(f.months, month, r.qty); tallyIn(f.suppliers, sk, r.qty, r.rate);
    if (r.sku) { add(f.skus, skuKey(r.sku), r.qty); if (!skuLabel.has(skuKey(r.sku))) skuLabel.set(skuKey(r.sku), r.sku.toUpperCase().replace(/\s+/g, ' ').trim()); }
    add(f.shades, cleanName(r.code) || '', r.qty); add(f.parts, r.part.toUpperCase(), r.qty);
    fabrics.set(fam, f);
    const s = suppliers.get(sk) ?? { key: sk, name: sup.nameOf(sk), meters: 0, rated: 0, spend: 0, fabrics: new Map(), months: new Map(), ordered: 0, received: 0, leadDays: null, leadOrders: 0, handTyped: sk.startsWith('n:') };
    s.meters += r.qty; if (r.rate !== null) { s.rated += r.qty; s.spend += r.qty * r.rate; }
    tallyIn(s.fabrics, fam, r.qty, r.rate); add(s.months, month, r.qty);
    suppliers.set(sk, s);
    total.meters += r.qty; if (r.rate !== null) { total.rated += r.qty; total.spend += r.qty * r.rate; }
    const mm = byMonth.get(month) ?? new Map<string, number>(); add(mm, fam, r.qty); byMonth.set(month, mm);
    if (r.rate !== null) {
      const p = points.get(r.itemId) ?? { itemId: r.itemId, po: r.po, date: r.poDate ?? r.date, supplier: sk, rate: r.rate, qty: 0, fam };
      p.qty += r.qty; points.set(r.itemId, p);
    }
    if (r.sku && !DESIGN.test(skuKey(r.sku))) add(skus, skuKey(r.sku), r.qty);
    if (merge.codes.includes(cleanName(r.name))) add(codes, cleanName(r.name), r.qty);
    if (!r.part) noPart += r.qty;
  }
  for (const p of [...points.values()].sort((a, b) => a.date.localeCompare(b.date) || a.po - b.po)) fabrics.get(p.fam)!.points.push(p);
  // Delivered against ordered (finished orders), and days from the order to its first delivery.
  const firstIn = new Map<string, string>();
  for (const r of receipts) if (!firstIn.has(r.poId) || r.date < firstIn.get(r.poId)!) firstIn.set(r.poId, r.date);
  const lead = new Map<string, number[]>(), seenPo = new Set<string>(), handPos = new Set<string>();
  for (const l of lines) {
    if (!l.poDate || l.poDate < start || !isM(l.unit)) continue;
    const sk = sup.keyOf(l), s = suppliers.get(sk);
    if (!l.vendorId) handPos.add(l.poId);
    if (s && (l.status === 'completed' || l.status === 'closed')) { s.ordered += Math.max(0, l.ordered - l.cancelled); s.received += l.received; }
    if (s && !seenPo.has(l.poId) && firstIn.has(l.poId)) {
      seenPo.add(l.poId);
      const days = Math.max(0, Math.round((Date.parse(firstIn.get(l.poId)!) - Date.parse(l.poDate)) / 86400000));
      lead.set(sk, [...(lead.get(sk) ?? []), days]);
    }
  }
  for (const [k, d] of lead) { const s = suppliers.get(k)!; s.leadOrders = d.length; s.leadDays = r1(d.reduce((a, b) => a + b, 0) / d.length); }
  const other = new Map<string, number>();
  for (const r of inP) if (!isM(r.unit)) add(other, unitOf(r.unit), r.qty);
  const itemIds = new Set(rows.map(r => r.itemId)), ratedIds = new Set(rows.filter(r => r.rate !== null).map(r => r.itemId));
  const byMeters = <X extends { meters: number }>(m: Map<string, X>) => [...m.values()].sort((a, b) => b.meters - a.meters);
  return {
    ...total, months, perMonth: total.meters / months.length, otherUnits: [...other].map(([unit, qty]) => ({ unit, qty })),
    fabrics: byMeters(fabrics), suppliers: byMeters(suppliers), byMonth,
    lines: itemIds.size, ratedLines: ratedIds.size, noPart,
    nonDesign: [...skus].map(([sku, meters]) => ({ sku, meters })).sort((a, b) => b.meters - a.meters),
    codes: [...codes].map(([name, meters]) => ({ name, meters })), handTypedPos: handPos.size, supplierJoins: sup.joins, skuLabel,
  };
}
