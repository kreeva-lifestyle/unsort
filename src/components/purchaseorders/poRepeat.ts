// How the PO form fills itself from a saved order (edit, Duplicate, Raise
// POs): the line and charge mapping, split out of POForm (200-line limit).
// The "Order again" card that also used it was taken out (owner, 27 Dec 2026).
import { blankItem, type FormItem } from './POItemRows';
import type { Charges } from './POFormCharges';
import type { PurchaseOrder, PurchaseOrderItem } from '../../types/database';

type Line = Pick<PurchaseOrderItem, 'sku' | 'item_name' | 'fabric_code' | 'quantity' | 'unit' | 'rate'>
  & Partial<Pick<PurchaseOrderItem, 'id' | 'received_qty' | 'cancelled_at' | 'component' | 'buffer_qty'>>;

/** Form rows from saved lines. A cancelled line never comes along; an edited line (keepIds) keeps its id and what arrived on it. */
export function toFormItems(lines: Line[] | undefined, keepIds: boolean): FormItem[] {
  const kept = (lines ?? []).filter(it => !it.cancelled_at);
  if (!kept.length) return [blankItem()];
  return kept.map(it => ({
    ...blankItem(),
    ...(keepIds && it.id ? { id: it.id, received: Number(it.received_qty || 0), ordered: Number(it.quantity), hadPart: !!(it.component || '').trim() } : {}),
    sku: it.sku ?? '', item_name: it.item_name ?? '', fabric_code: it.fabric_code ?? '', component: it.component ?? '',
    quantity: String(it.quantity), buffer: Number(it.buffer_qty || 0), unit: it.unit ?? '', rate: it.rate == null ? '' : String(it.rate),
  }));
}

type ChargeSrc = Partial<Pick<PurchaseOrder, 'discount_type' | 'discount_value' | 'tax_percent' | 'other_charges'>> | null | undefined;
export const chargesOf = (s: ChargeSrc): Charges => ({
  discountType: s?.discount_type ?? 'flat', discountValue: s?.discount_value ? String(s.discount_value) : '',
  taxPercent: s?.tax_percent ? String(s.tax_percent) : '', otherCharges: s?.other_charges ? String(s.other_charges) : '',
});
export const hasCharges = (s: ChargeSrc) => !!(s?.discount_value || s?.tax_percent || s?.other_charges);
