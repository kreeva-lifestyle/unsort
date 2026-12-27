// Fabric analysis — the reads (owner, 27 Dec 2026: "Need option in PO for
// fabric analysis"). Two queries over the last 24 months, so the period
// chips switch without a reload:
//   receipts — every delivery on a fabric order: what came, when, from whom,
//              at the rate on the line, for which design and part. This is
//              what was used: the app records fabric bought, not fabric cut.
//   lines    — every fabric order line: ordered against received, for
//              "delivered vs ordered" and the days a supplier takes.
// Drafts and cancelled orders are left out. Plus the names the owner marked
// "keep separate" for the smart merge (app_settings fabric_name_merges).
import { supabase } from '../../../lib/supabase';

export const MONTHS_BACK = 24;
export const ROW_CAP = 5000;
export const MERGE_KEY = 'fabric_name_merges';

export interface FabReceipt {
  poId: string; po: number; poDate: string | null; status: string; vendorId: string | null; vendor: string;
  itemId: string; name: string; code: string; sku: string; part: string; unit: string; rate: number | null;
  date: string; qty: number;
}
export interface FabLine {
  poId: string; po: number; poDate: string | null; status: string; vendorId: string | null; vendor: string;
  itemId: string; name: string; unit: string; ordered: number; received: number; cancelled: number;
}
export interface FabricData { receipts: FabReceipt[]; lines: FabLine[]; keep: string[]; capped: boolean }

interface PoHead { id: string; po_number: number; status: string; po_date: string | null; vendor_id: string | null; vendor_name: string | null }
type One<X> = X | X[] | null;
const one = <X,>(x: One<X>): X | null => (Array.isArray(x) ? x[0] ?? null : x);
const num = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v));
interface ReceiptRow { received_qty: number | string; receipt_date: string; po_item_id: string;
  purchase_order_items: One<{ item_name: string; fabric_code: string | null; sku: string | null; component: string | null; unit: string | null; rate: number | string | null; purchase_orders: One<PoHead> }> }
interface LineRow { id: string; item_name: string; unit: string | null; quantity: number | string; received_qty: number | string | null; cancelled_qty: number | string | null; purchase_orders: One<PoHead> }

const HEAD = 'id, po_number, status, po_date, vendor_id, vendor_name';

export async function loadFabricData(): Promise<FabricData> {
  const d = new Date(); d.setMonth(d.getMonth() - MONTHS_BACK);
  const since = d.toISOString().slice(0, 10);
  const [r, l, k] = await Promise.all([
    supabase.from('purchase_order_receipts')
      .select(`received_qty, receipt_date, po_item_id, purchase_order_items!inner(item_name, fabric_code, sku, component, unit, rate, purchase_orders!inner(${HEAD}, po_type))`)
      .eq('purchase_order_items.purchase_orders.po_type', 'fabric')
      .gte('receipt_date', since).order('receipt_date', { ascending: false }).limit(ROW_CAP),
    supabase.from('purchase_order_items')
      .select(`id, item_name, unit, quantity, received_qty, cancelled_qty, purchase_orders!inner(${HEAD}, po_type)`)
      .eq('purchase_orders.po_type', 'fabric').not('purchase_orders.status', 'in', '("draft","cancelled")')
      .gte('purchase_orders.po_date', since).limit(ROW_CAP),
    supabase.from('app_settings').select('value').eq('key', MERGE_KEY).maybeSingle(),
  ]);
  const error = r.error || l.error || k.error;
  if (error) throw error;
  const receipts: FabReceipt[] = ((r.data ?? []) as unknown as ReceiptRow[]).flatMap(x => {
    const it = one(x.purchase_order_items), po = it && one(it.purchase_orders);
    if (!it || !po || po.status === 'draft' || po.status === 'cancelled') return [];
    return [{
      poId: po.id, po: po.po_number, poDate: po.po_date, status: po.status, vendorId: po.vendor_id, vendor: (po.vendor_name || '').trim(),
      itemId: x.po_item_id, name: it.item_name || '', code: (it.fabric_code || '').trim(), sku: (it.sku || '').trim(), part: (it.component || '').trim(),
      unit: it.unit || '', rate: num(it.rate), date: x.receipt_date, qty: Number(x.received_qty) || 0,
    }];
  });
  const lines: FabLine[] = ((l.data ?? []) as unknown as LineRow[]).flatMap(x => {
    const po = one(x.purchase_orders);
    if (!po) return [];
    return [{
      poId: po.id, po: po.po_number, poDate: po.po_date, status: po.status, vendorId: po.vendor_id, vendor: (po.vendor_name || '').trim(),
      itemId: x.id, name: x.item_name || '', unit: x.unit || '', ordered: Number(x.quantity) || 0, received: Number(x.received_qty) || 0, cancelled: Number(x.cancelled_qty) || 0,
    }];
  });
  const kv = (k.data?.value ?? null) as { keep?: unknown } | null;
  const keep = Array.isArray(kv?.keep) ? kv!.keep.filter((s): s is string => typeof s === 'string') : [];
  return { receipts, lines, keep, capped: receipts.length >= ROW_CAP || lines.length >= ROW_CAP };
}

/** Save the names kept apart from the smart merge (operator and up may write settings). */
export async function saveKeep(keep: string[]): Promise<void> {
  const { error } = await supabase.from('app_settings').upsert({ key: MERGE_KEY, value: { keep }, updated_at: new Date().toISOString() }, { onConflict: 'key' });
  if (error) throw error;
}
