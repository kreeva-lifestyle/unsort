// Every problem a save of the PO form would refuse, all at once, for the red
// marks on the form (owner, 27 Dec 2026: the phone design marks each one, not
// only the first). Display only: poPayload stays the one rule book for what
// may be saved — it decides the save, and its first problem is the message in
// the bar at the bottom. These checks copy poPayload's, field by field, so a
// mark never disagrees with what Save says.
import { num, touchedRow, partOptional, type POFormState } from './poFormSave';
import { cleanComponent } from './POComponentField';
import type { FormItem } from './POItemRows';
import type { PurchaseOrderType } from '../../types/database';

export interface RowProblems { name?: string; sku?: string; code?: string; part?: string; qty?: string; rate?: string }
export interface FormProblems {
  /** The vendor is missing, not in Contacts, or has no phone (said at the vendor box). */
  vendor: boolean;
  type: boolean;
  /** No line typed into at all. */
  noItems: boolean;
  /** One entry per item card, in the form's order. */
  rows: RowProblems[];
  discount: string; tax: string; pieces: string;
  count: number;
}

/** What a save would refuse on one item card; nothing for a line not typed into, or while no type is picked
 *  (the fabric code and "Fabric is for" hang on it: poPayload stops there too). Also tells the lump-sum item
 *  list whether every line is finished (POItemRows). */
export function rowProblems(it: FormItem, poType: PurchaseOrderType | '', keepIds: boolean): RowProblems {
  const fabric = poType === 'fabric';
  const skuRequired = poType === 'fabric' || poType === 'material';
  const r: RowProblems = {};
  if (!poType || !touchedRow(it, fabric)) return r;
  if (!it.item_name.trim()) r.name = 'Item name is required';
  if (skuRequired && !it.sku.trim()) r.sku = 'SKU is required for Fabric / Material items';
  if (fabric && !it.fabric_code.trim()) r.code = 'Fabric code is required for fabric items';
  if (fabric && !cleanComponent(it.component) && !partOptional(it, keepIds)) r.part = 'Choose what this fabric is for — lehenga, blouse, dupatta…';
  if (num(it.quantity) <= 0) r.qty = 'Quantity must be greater than 0';
  else if (it.received && num(it.quantity) < it.received && num(it.quantity) < (it.ordered ?? Infinity)) r.qty = `${it.received} already arrived — the quantity cannot go below that`;
  if (it.rate && num(it.rate) < 0) r.rate = 'Rate cannot be negative';
  return r;
}

export function formProblems(f: POFormState, subtotal: number, keepIds: boolean): FormProblems {
  const fabric = f.poType === 'fabric';
  const vendor = !f.vendor.name.trim() || (!keepIds && (!f.vendor.id || f.vendor.phone.replace(/\D/g, '').length < 10));
  const type = !f.poType;
  const rows: RowProblems[] = f.items.map(it => rowProblems(it, f.poType, keepIds));
  const noItems = !type && !f.items.some(it => touchedRow(it, fabric));
  const discount = f.discountType === 'percentage' && num(f.discountValue) > 100 ? 'Discount cannot exceed 100%'
    : f.discountType === 'flat' && num(f.discountValue) > subtotal ? 'Discount cannot exceed the subtotal' : '';
  const tax = num(f.taxPercent) > 100 ? 'Tax % cannot exceed 100' : '';
  const n = Number(f.forPieces);
  const pieces = !f.lumpSum && !f.forPieces.trim() ? 'For how many pcs is required — or tick Lump sum'
    : !f.lumpSum && f.forPieces.trim() && (!Number.isInteger(n) || n <= 0) ? 'For how many pcs must be a whole number greater than 0' : '';
  const count = [vendor, type, noItems, !!discount, !!tax, !!pieces].filter(Boolean).length
    + rows.reduce((s, r) => s + Object.keys(r).length, 0);
  return { vendor, type, noItems, rows, discount, tax, pieces, count };
}
