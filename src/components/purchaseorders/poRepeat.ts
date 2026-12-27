// "Order again" (owner, 27 Dec 2026: repeat a vendor's last order in one
// tap). Shared by the PO form's first fill (edit, Duplicate, Raise POs) and
// by the "Order again" card: the same line mapping, so a repeat is exactly a
// Duplicate of the vendor's last order with today's date. Split out of
// POForm (200-line limit).
import { supabase } from '../../lib/supabase';
import { logSwallowed } from '../../lib/errorLogger';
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

export type LastOrder = Pick<PurchaseOrder, 'id' | 'po_number' | 'po_type' | 'po_date' | 'payment_terms' | 'for_pieces' | 'lump_sum'
  | 'discount_type' | 'discount_value' | 'tax_percent' | 'other_charges'> & { items: Line[] };

// Only the newest pick's answer is used: a slow answer for a vendor picked before must not show.
let latest = 0;

/** The vendor's newest order that was really placed: not a draft, not cancelled. One indexed look-up per pick. */
export async function lastOrderOf(vendorId: string): Promise<LastOrder | null | 'stale'> {
  const mine = ++latest;
  const { data, error } = await supabase.from('purchase_orders')
    .select('id, po_number, po_type, po_date, payment_terms, for_pieces, lump_sum, discount_type, discount_value, tax_percent, other_charges, purchase_order_items(sku, item_name, fabric_code, component, quantity, unit, rate, buffer_qty, cancelled_at, sort_order)')
    .eq('vendor_id', vendorId).not('status', 'in', '(draft,cancelled)')
    .order('created_at', { ascending: false }).limit(1);
  if (mine !== latest) return 'stale';
  if (error) { logSwallowed('PO order again', error); return null; } // a convenience: the form works without it
  const row = data?.[0] as (Omit<LastOrder, 'items'> & { purchase_order_items?: (Line & { sort_order?: number | null })[] }) | undefined;
  if (!row) return null;
  const items = [...(row.purchase_order_items ?? [])].sort((a, b) => Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0)).filter(it => !it.cancelled_at);
  return items.length ? { ...row, items } : null;
}
