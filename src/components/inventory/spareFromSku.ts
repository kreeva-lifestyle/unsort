// Add Spare Part: what a SKU tells the form (owner, 23 Dec 2026: "Make spare part more smart now we know the
// category and component, size. Auto select based on sku.").
//  · Category: the one the SKU's pieces in Inventory are filed under, since a spare pairs only with pieces of
//    its own category (Matches and Complete compare them); else the one its earlier spare parts use; else the
//    master sheet's category by name (LEHENGA CHOLI → Lehenga Choli, matchMasterCategory).
//  · SKU saved: as its pieces spell it, else as the master sheet does, so "drs22" still pairs with DRS22.
//  · Size: Dupatta takes N/A; a semi-stitched design's Lehenga or Blouse is Semi-Stitched; a stitched design
//    offers only its own sizes (its one size, when it has one); a size typed after the SKU (DRS200-M) is picked.
//    Semi-Stitched is offered only for a Lehenga or Blouse, as the save allows.
//  · Component: the person's choice from the category's parts — the sheet's part names (BOTTOM, KURTA,
//    JACKET) do not line up with Inventory's components, so they are not used to narrow it.
import { supabase } from '../../lib/supabase';
import { logSwallowed } from '../../lib/errorLogger';
import { matchMasterCategory } from '../minis/costing/masterCategory';
import { isDupatta, isLehenga, isBlouse } from '../../lib/garmentHelpers';
import type { Product as Design } from '../../hooks/useProductCatalog';

export const SIZES = ['N/A', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'Semi-Stitched'];
export type CategorySource = 'pieces' | 'spares' | 'master';
/** `key`: the SKU these facts are for (upper case). `productId` null: nothing says the category. */
export interface SkuFacts { key: string; productId: string | null; source: CategorySource | null; pieceSku: string | null }

const like = (s: string) => s.replace(/[\\%_]/g, c => `\\${c}`);
const same = (a: string, b: string) => a.trim().toUpperCase() === b.trim().toUpperCase();
/** The value seen most often (the first seen wins a tie); null when there is none. */
function most(values: (string | null | undefined)[]): string | null {
  const n = new Map<string, number>();
  for (const v of values) if (v) n.set(v, (n.get(v) ?? 0) + 1);
  let best: string | null = null, top = 0;
  for (const [v, c] of n) if (c > top) { best = v; top = c; }
  return best;
}

/** `who`: the form asking, for the error log (Add spare part, Add item). */
export async function skuFacts(sku: string, design: Design | undefined, categories: { id: string; name: string }[], who = 'Add spare part'): Promise<SkuFacts> {
  const typed = sku.trim(), known = new Set(categories.map(c => c.id));
  const [items, extras] = await Promise.all([
    supabase.from('inventory_items').select('product_id, serial_number').ilike('serial_number', like(typed)).limit(500),
    supabase.from('inventory_extras').select('product_id').ilike('sku', like(typed)).limit(500),
  ]);
  if (items.error) logSwallowed(`${who}: category from pieces`, items.error);
  if (extras.error) logSwallowed(`${who}: category from spare parts`, extras.error);
  const pieces = (items.data ?? []) as { product_id: string | null; serial_number: string | null }[];
  const ok = (id: string | null | undefined): id is string => !!id && known.has(id);
  const fromPieces = most(pieces.map(p => p.product_id).filter(ok));
  const fromSpares = most(((extras.data ?? []) as { product_id: string | null }[]).map(e => e.product_id).filter(ok));
  const name = matchMasterCategory(design?.category, categories.map(c => c.name));
  const fromMaster = (name && categories.find(c => c.name === name)?.id) || null;
  const base = { key: typed.toUpperCase(), pieceSku: most(pieces.map(p => p.serial_number?.trim())) };
  if (fromPieces) return { ...base, productId: fromPieces, source: 'pieces' };
  if (fromSpares) return { ...base, productId: fromSpares, source: 'spares' };
  return { ...base, productId: fromMaster, source: fromMaster ? 'master' : null };
}

/** The sizes to offer for this part of the design, the one to pick (null: the person picks) and why. */
export interface SizeChoice { options: string[]; pick: string | null; why: string }
export function sizeChoice(component: string, design: Design | undefined, typed: string | null): SizeChoice {
  if (component && isDupatta(component)) return { options: ['N/A'], pick: 'N/A', why: 'N/A for Dupatta' };
  const semiOk = !component || isLehenga(component) || isBlouse(component);
  let options = SIZES.filter(s => s !== 'N/A' && (semiOk || s !== 'Semi-Stitched'));
  let pick: string | null = null, why = '';
  if (design) {
    const own = options.filter(s => design.sizes.some(d => same(d, s)));
    if (design.sizes.length && own.length) {
      options = own;
      if (own.length === 1) { pick = own[0]; why = 'the design’s only size'; } else why = 'the design’s sizes';
    } else if (!design.sizes.length && /semi/i.test(design.size ?? '') && component && semiOk) { pick = 'Semi-Stitched'; why = 'semi-stitched design'; }
  }
  const t = typed ? options.find(s => same(s, typed)) : undefined;
  if (t) { pick = t; why = 'typed with the SKU'; }
  return { options, pick, why };
}
