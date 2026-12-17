// Myntra File Convertor: reads Myntra's new settlement file. Only its forward_settled and
// reverse_settled sheets are used (the owner's own working sheets and Myntra's other sheets are
// ignored). The header row is FOUND (Myntra puts two group-title rows above it), columns are matched
// by name, not by letter, so a column Myntra moves still lands right. Every message thrown here stays
// under 80 characters with no '<' or '{', so friendlyError shows it as it is.
import { blank, clean, type Src } from './myntraCells';

export type Kind = 'fwd' | 'rev';
export interface MyntraSheet { kind: Kind; sheet: string; rows: Src[]; skipped: number }
export const MAX_FILE_BYTES = 30 * 1024 * 1024;

const SHEET: Record<Kind, string> = { fwd: 'forward_settled', rev: 'reverse_settled' };

/** Columns the old files are built from: a file without one of them is refused, not half-converted. */
const NEED = ('order_release_id seller_order_id hsn_code brand gender article_type article_level '
  + 'expected_settled_amount_postpaid settled_amount_postpaid amount_pending_settlement_postpaid utr_number_postpaid settlement_date_postpaid_payment '
  + 'expected_settled_amount_prepaid settled_amount_prepaid amount_pending_settlement_prepaid utr_number_prepaid settlement_date_prepaid_payment '
  + 'mrp seller_discount seller_product_amount_postpaid seller_product_amount_prepaid platform_discount customer_paid_amount seller_tier '
  + 'commission_percent_incl_gst commission_amount_incl_gst_postpaid commission_amount_incl_gst_prepaid fixed_fee_postpaid fixed_fee_prepaid '
  + 'logistics_postpaid logistics_prepaid shipped_fee_postpaid shipped_fee_prepaid product_tax_category total_tax_rate taxable_amount '
  + 'igst_amount cgst_amount sgst_amount tcs_amount_postpaid tds_amount_postpaid tcs_amount_prepaid tds_amount_prepaid packing_date '
  + 'delivery_date return_date return_type seller_gst invoice_number packet_id shipment_zone_classification delivery_pin_code '
  + 'shipping_city shipping_state shipping_pin_code').split(' ');

/** A header in lower case, with the two names that differ between the sheets made the same
 *  ("Logistics_Cost_Forward_incl_Tax_Prepaid" and "…Reverse…" are both "logistics_prepaid"). */
export function headKey(h: unknown): string {
  return clean(h).toLowerCase()
    .replace(/^logistics_cost_(forward|reverse)_incl_tax_(postpaid|prepaid)$/, 'logistics_$2')
    .replace(/^(forward|reverse)_additional_charges_(postpaid|prepaid)$/, 'additional_charges_$2');
}

/** The rows of one sheet as objects keyed by header. Rows without an order number are left out
 *  (blank lines, a totals line) and counted. */
export function sheetRows(grid: unknown[][], kind: Kind, sheet: string): MyntraSheet {
  const at = grid.slice(0, 15).findIndex(r => (r || []).some(c => headKey(c) === 'order_release_id'));
  if (at < 0) throw new Error(`${sheet}: no order_release_id header in its first rows`);
  const keys = (grid[at] || []).map(headKey);
  const missing = NEED.filter(k => !keys.includes(k));
  if (missing.length) throw new Error(`${sheet}: column ${missing[0]} is missing${missing.length > 1 ? ` (+${missing.length - 1} more)` : ''}`);
  const id = keys.indexOf('order_release_id');
  const rows: Src[] = [];
  let skipped = 0;
  for (const r of grid.slice(at + 1)) {
    if (!r || r.every(c => blank(c))) continue;
    if (!/^\d+$/.test(clean(r[id]))) { skipped++; continue; }
    const o: Src = {};
    keys.forEach((k, j) => { if (k && !(k in o)) o[k] = r[j] ?? null; });
    rows.push(o);
  }
  return { kind, sheet, rows, skipped };
}

/** Both sheets of the uploaded file; a sheet the file does not have comes back as null. */
export async function readMyntra(bytes: Uint8Array): Promise<Record<Kind, MyntraSheet | null>> {
  // An .xlsx is a zip (PK…), an old .xls starts D0 CF: anything else is not an Excel file.
  const zip = bytes[0] === 0x50 && bytes[1] === 0x4b, xls = bytes[0] === 0xd0 && bytes[1] === 0xcf;
  if (!zip && !xls) throw new Error('This is not an Excel file. Pick Myntra’s settlement .xlsx');
  const XLSX = await import('xlsx');
  let wb: import('xlsx').WorkBook;
  try { wb = XLSX.read(bytes, { type: 'array' }); }
  catch { throw new Error('This is not an Excel file. Pick Myntra’s settlement .xlsx'); }
  const out: Record<Kind, MyntraSheet | null> = { fwd: null, rev: null };
  for (const kind of ['fwd', 'rev'] as Kind[]) {
    const name = wb.SheetNames.find(n => n.toLowerCase().replace(/[^a-z]/g, '') === SHEET[kind].replace('_', ''));
    if (!name) continue;
    const grid = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1, raw: true, defval: null });
    out[kind] = sheetRows(grid, kind, name);
  }
  if (!out.fwd && !out.rev) throw new Error('No forward_settled or reverse_settled sheet in this file');
  return out;
}
