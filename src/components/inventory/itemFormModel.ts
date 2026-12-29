// Add / Edit Item: the form's shape and what the SKU and its category tell the size (owner, 29 Dec 2026:
// "adding item should be easy you know which category is there so whether this product is semi-stitched").
//  · Offered: only the sizes the save allows for the category's parts (Inventory.tsx handleSubmit): N/A only
//    for a Dupatta-only category, Semi-Stitched only with a Lehenga and no bottom or pant. No category yet:
//    every size.
//  · Picked: N/A for a Dupatta-only category; Semi-Stitched for a design the master sheet calls semi-stitched;
//    a stitched design offers only its own sizes, and its one size when it has one; a size typed after the
//    SKU (DRS200-M) wins.
//  · A line being edited always keeps its saved size on offer. Pure: no React, no Supabase.
import { isDupatta, isLehenga, isBottomType } from '../../lib/garmentHelpers';
import type { Product as Design } from '../../hooks/useProductCatalog';

export const ITEM_SIZES = ['N/A', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'Semi-Stitched'];
export const MARKETPLACES = ['Myntra-Fusionic', 'Ajio-Fusionic', 'Tanuka', 'Svaraa', 'Amazon'];

/** The Add / Edit Item form. No `link`: the field is gone (owner, 29 Dec 2026), and an update that leaves it
 *  out keeps a link an older line already has. */
export interface ItemFormState {
  product_id: string; serial_number: string; size: string; status: string; location: string; manufacturer: string;
  notes: string; order_id: string; marketplace: string; ticket_id: string; quantity: string;
}
export const EMPTY_ITEM_FORM: ItemFormState = {
  product_id: '', serial_number: '', size: '', status: 'unsorted', location: '', manufacturer: '',
  notes: '', order_id: '', marketplace: '', ticket_id: '', quantity: '1',
};

export interface ItemSizeChoice { options: string[]; pick: string | null; why: string }
const same = (a: string, b: string) => a.trim().toUpperCase() === b.trim().toUpperCase();

/** `parts`: the category's component names. `typed`: a size typed after the SKU. `keep`: a saved size to offer. */
export function itemSizeChoice(parts: string[], design: Design | undefined, typed: string | null, keep = ''): ItemSizeChoice {
  const out = (c: ItemSizeChoice): ItemSizeChoice => (keep && !c.options.includes(keep) ? { ...c, options: [...c.options, keep] } : c);
  if (!parts.length) return out({ options: ITEM_SIZES, pick: null, why: '' });
  if (parts.every(isDupatta)) return out({ options: ['N/A'], pick: 'N/A', why: 'N/A for Dupatta' });
  const semiOk = parts.some(isLehenga) && !parts.some(isBottomType);
  let options = ITEM_SIZES.filter(s => s !== 'N/A' && (semiOk || s !== 'Semi-Stitched'));
  let pick: string | null = null, why = '';
  if (design) {
    const own = options.filter(s => design.sizes.some(d => same(d, s)));
    if (design.sizes.length && own.length) {
      options = own;
      if (own.length === 1) { pick = own[0]; why = 'the design’s only size'; } else why = 'the design’s sizes';
    } else if (!design.sizes.length && /semi/i.test(design.size ?? '') && semiOk) { pick = 'Semi-Stitched'; why = 'semi-stitched design'; }
  }
  const t = typed ? options.find(s => same(s, typed)) : undefined;
  if (t) { pick = t; why = 'typed with the SKU'; }
  return out({ options, pick, why });
}

/** "LEHENGA CHOLI" → "Lehenga Choli": the master sheet writes categories in capitals. */
export const titleCase = (s: string) => s.toLowerCase().replace(/(^|[\s/-])(\w)/g, (_, a: string, b: string) => a + b.toUpperCase());
