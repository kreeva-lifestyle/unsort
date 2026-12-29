// Embroidery job form: what Inventory and Spare Parts hold of the design (owner, 17 Dec 2026: "When
// user types sku show inventory details and spare part details … see whats missing and what extra we
// have"). Read once the SKU is typed: the design's pieces in Inventory (inventory_items by
// serial_number, each with the parts it is missing or has damaged) and its spare parts
// (inventory_extras by sku). Everyone signed in may read both. partLines() is the per-part summary.
// The PO form reads it too (SkuStockPanel, 21 Dec 2026).
import { supabase } from '../../lib/supabase';
import { logSwallowed } from '../../lib/errorLogger';

export type PieceStatus = 'unsorted' | 'damaged' | 'completed';
export interface StockPiece { status: PieceStatus; size: string; missing: string[]; damaged: string[] }
export interface StockSpare { part: string; size: string; qty: number }
export interface SkuStock { pieces: StockPiece[]; spares: StockSpare[]; parts: string[]; failed: boolean }
/** One part of the design: how many open pieces lack it (missing or damaged) and how many spares there are. */
export interface PartLine { part: string; need: number; damaged: number; needSizes: string; spare: number; spareSizes: string }

type CompRow = { status: string | null; components: { name: string | null; component_code: string | null } | null };
type ItemRow = { status: string | null; size: string | null; quantity: number | null; item_components: CompRow[] | null };
type SpareRow = { component_name: string | null; size: string | null; quantity: number | null };

const like = (s: string) => s.replace(/[\\%_]/g, c => `\\${c}`);
const word = (s: string | null | undefined) => (s ?? '').trim();
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const names = (comps: CompRow[], status: string) => comps.filter(c => c.status === status).map(c => word(c.components?.name)).filter(Boolean);

export async function readStock(sku: string): Promise<SkuStock> {
  const [items, extras] = await Promise.all([
    supabase.from('inventory_items').select('status, size, quantity, item_components(status, components(name, component_code))').ilike('serial_number', like(sku)).limit(300),
    supabase.from('inventory_extras').select('component_name, size, quantity').ilike('sku', like(sku)).gt('quantity', 0).limit(200),
  ]);
  if (items.error) logSwallowed('In stock panel: inventory of a design', items.error);
  if (extras.error) logSwallowed('In stock panel: spare parts of a design', extras.error);
  const order = new Map<string, string>();   // part → its component code, to list parts in the product's own order
  // A line holds `quantity` identical pieces (29 Dec 2026): it counts that many times.
  const pieces = ((items.data ?? []) as unknown as ItemRow[]).flatMap((r): StockPiece[] => {
    const comps = r.item_components ?? [];
    comps.forEach(c => { const n = word(c.components?.name); if (n && ![...order.keys()].some(k => same(k, n))) order.set(n, word(c.components?.component_code)); });
    const status: PieceStatus = r.status === 'damaged' ? 'damaged' : r.status === 'unsorted' ? 'unsorted' : 'completed';
    const piece: StockPiece = { status, size: word(r.size) || '—', missing: names(comps, 'missing'), damaged: names(comps, 'damaged') };
    return Array.from({ length: Math.min(9999, Math.max(1, Number(r.quantity) || 1)) }, () => piece);
  });
  const spares = ((extras.data ?? []) as SpareRow[]).map(e => ({ part: word(e.component_name), size: word(e.size) || '—', qty: Number(e.quantity) || 0 })).filter(s => s.part && s.qty > 0);
  const parts = [...order.entries()].sort((a, b) => a[1].localeCompare(b[1], undefined, { numeric: true })).map(([n]) => n);
  spares.forEach(s => { if (!parts.some(p => same(p, s.part))) parts.push(s.part); });
  return { pieces, spares, parts, failed: !!items.error || !!extras.error };
}

/** Each size with how many, the most first: "S ×2, XL" for pieces; for spares "S 2 · M 3",
 *  or just the size when all of them are one size (the count already shows beside it). */
function tally(list: [string, number][], spares = false): string {
  const by = new Map<string, number>();
  list.forEach(([k, n]) => by.set(k, (by.get(k) ?? 0) + n));
  const sizes = [...by.entries()].sort((a, b) => b[1] - a[1]);
  if (spares) return sizes.length === 1 ? sizes[0][0] : sizes.map(([k, n]) => `${k} ${n}`).join(' · ');
  return sizes.map(([k, n]) => (n > 1 ? `${k} ×${n}` : k)).join(', ');
}

/** Per part of the design: the open pieces (unsorted or damaged) that lack it, against the spares of it. */
export function partLines(s: SkuStock): PartLine[] {
  const open = s.pieces.filter(p => p.status !== 'completed');
  return s.parts.map(part => {
    const lack = open.filter(p => p.missing.some(m => same(m, part)) || p.damaged.some(m => same(m, part)));
    const spares = s.spares.filter(x => same(x.part, part));
    return {
      part, need: lack.length, damaged: lack.filter(p => p.damaged.some(m => same(m, part))).length,
      needSizes: tally(lack.map(p => [p.size, 1])), spare: spares.reduce((t, x) => t + x.qty, 0), spareSizes: tally(spares.map(x => [x.size, x.qty]), true),
    };
  });
}
