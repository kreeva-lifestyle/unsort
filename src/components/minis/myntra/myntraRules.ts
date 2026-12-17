// Myntra File Convertor: one order of the new file → the cells of one row of the old PG file, keyed
// by the old header. The owner's formulas (Sheet1 of the old June files) for the columns they marked;
// the rest worked out from the June files, where every column then matched the old files apart from
// Myntra's own changed figures (a paise here and there):
//  • Commission and its TCS / TDS are taken off a sale (minus) and given back on a return (plus).
//  • The new file's logistics includes 18% GST and Myntra's payment gateway fee:
//    logistics = (fixed fee + shipping fee + gateway fee) × 1.18.
//  • seller_product_amount is the invoice value (taxable + GST), as in the old files: on 220 June
//    orders it is a paisa off postpaid + prepaid (2955.99 against 2956), and the old files had it.
//  • Prepaid / postpaid: an order's side is where its money was settled. A few orders put the product
//    amount on the COD side while the money came as prepaid (12 in June); the old file followed the
//    money, so the payment and deduction columns do too. On a sale the commission %, platform fee,
//    cart and coupon columns follow the product amount instead, as the old forward file did.
//  • Payments are to 3 decimals, as the old files had them (Myntra's new file has 2458.99973 for 2459).
import { blank, cb, cd, cid, clean, cn, cs, ct, excelDate, round, stateCode, toNum, type Cell, type Src } from './myntraCells';
import type { Kind } from './myntraRead';

/** `bad` / `badDate`: per column, cells that were not a number / not a date (read as 0 / left empty). */
export interface Ctx { kind: Kind; bad: Map<string, number>; badDate: Map<string, number> }
export interface RowOut {
  cells: Record<string, Cell>;
  settled: { day: number | null; amount: number }[];
  /** The payment follows the money, not the product amount, on this order. */
  moved: boolean;
  /** Myntra charged something the June files never had (tech enablement, royalty, pick and pack…). */
  extra: boolean;
}

/** What the customer paid on each side, [prepaid, postpaid]: the product amount as it is, unless
 *  the money was settled on a side the product amount is not on. Then the amount follows the money;
 *  money on both sides with the amount on one is split as the commission was. */
export function payments(V: number, W: number, moneyPre: boolean, moneyPost: boolean, cPre: number, cPost: number): [number, number] {
  const total = V + W;
  if (moneyPre && moneyPost) {
    const cp = Math.abs(cPre), cq = Math.abs(cPost);
    if ((V !== 0 && W !== 0) || cp + cq === 0) return [W, V];
    const pre = round(total * cp / (cp + cq), 2);
    return [pre, round(total - pre, 2)];
  }
  if (moneyPre) return [total, 0];
  if (moneyPost) return [0, total];
  return [W, V];
}

export function convertRow(r: Src, c: Ctx): RowOut {
  const fwd = c.kind === 'fwd';
  const x = (h: string): number => {
    const v = toNum(r[h]);
    if (v === null) { c.bad.set(h, (c.bad.get(h) || 0) + 1); return 0; }
    return v;
  };
  const date = (h: string): number | null => {
    const d = excelDate(r[h]);
    if (d === null && !blank(r[h])) c.badDate.set(h, (c.badDate.get(h) || 0) + 1);
    return d;
  };
  const extras: number[] = [];
  const opt = (h: string): number => { const v = h in r ? x(h) : 0; extras.push(v); return v; };
  const abs = Math.abs, r5 = (v: number) => round(v, 5), z = cn(0);
  const V = x('seller_product_amount_postpaid'), W = x('seller_product_amount_prepaid');
  const cPost = x('commission_amount_incl_gst_postpaid'), cPre = x('commission_amount_incl_gst_prepaid');
  const tcsPost = x('tcs_amount_postpaid'), tcsPre = x('tcs_amount_prepaid'), tdsPost = x('tds_amount_postpaid'), tdsPre = x('tds_amount_prepaid');
  const lPost = x('logistics_postpaid'), lPre = x('logistics_prepaid'), L = abs(lPost) + abs(lPre);
  const fixed = x('fixed_fee_postpaid') + x('fixed_fee_prepaid'), shipped = x('shipped_fee_postpaid') + x('shipped_fee_prepaid');
  const pct = x('commission_percent_incl_gst'), rate = x('total_tax_rate'), taxable = x('taxable_amount'), discount = x('seller_discount');
  const inter = x('igst_amount') > 0;
  const dPre = date('settlement_date_prepaid_payment'), dPost = date('settlement_date_postpaid_payment');
  const sPre = x('settled_amount_prepaid'), sPost = x('settled_amount_postpaid');
  const ePre = x('expected_settled_amount_prepaid'), ePost = x('expected_settled_amount_postpaid');
  const moneyPre = dPre !== null || cPre !== 0 || ePre !== 0, moneyPost = dPost !== null || cPost !== 0 || ePost !== 0;
  const onPre = fwd ? W !== 0 : moneyPre, onPost = fwd ? V !== 0 : moneyPost;
  const take = (v: number) => r5(fwd ? -abs(v) : abs(v));
  const [pPre, pPost] = payments(V, W, moneyPre, moneyPost, cPre, cPost);
  const sign = fwd ? 1 : -1;
  const gateway = round(L / 1.18 - fixed - shipped, 3);
  const utrPre = ct(r.utr_number_prepaid), utrPost = ct(r.utr_number_postpaid);
  const ret = fwd ? excelDate(r.return_date) : date('return_date');
  const caseText = cs(inter ? 'Inter-State' : 'Intra-State');
  const side = (on: boolean, v: Cell): Cell => (on ? v : null);
  const coupon = cn(r5(taxable / 1000));
  // A sale's commission by side: Myntra's own figure when its split matches the amount's, otherwise
  // worked out from the amount on that side (the old file did the same on the odd orders).
  const agree = (cPre !== 0) === (W !== 0) && (cPost !== 0) === (V !== 0);
  const fee = (on: boolean, amt: number, comm: number) => (!on ? 0 : fwd && !agree ? round(amt * pct / 100, 3) : abs(comm));
  const feePre = fee(onPre, W, cPre), feePost = fee(onPost, V, cPost);
  const cells: Record<string, Cell> = {
    order_release_id: cid(r.order_release_id, '0'), order_line_id: null,
    return_type: blank(r.return_type) ? cs('null') : cs(clean(r.return_type)), return_date: ret !== null ? cd(ret) : cs('null'),
    packing_date: cd(date('packing_date')), delivery_date: fwd ? cd(date('delivery_date')) : null,
    ecommerce_portal_name: cs('Myntra Designs Pvt Ltd'), sku_code: null,
    invoice_number: cs(String(r.invoice_number ?? '').replace(/"/g, '').trim() + '""'),
    packet_id: cid(r.packet_id, '0'), hsn_code: cid(r.hsn_code), product_tax_category: ct(r.product_tax_category), currency: cs('INR'),
    seller_product_amount: cn(r5(taxable + x('igst_amount') + x('cgst_amount') + x('sgst_amount'))), postpaid_amount: cn(V), prepaid_amount: cn(W), mrp: cn(x('mrp')), total_discount_amount: cn(discount),
    shipping_case: caseText, shipping_case_s: caseText, total_tax_rate: cn(rate),
    igst_amount: cn(x('igst_amount')), cgst_amount: cn(x('cgst_amount')), sgst_amount: cn(x('sgst_amount')),
    tcs_amount: cn(r5(tcsPost + tcsPre)), tds_amount: cn(r5(tdsPost + tdsPre)),
    commission_percentage: fwd ? cn(pct) : null, minimum_commission: z,
    platform_fees: cn(r5(feePre + feePost)), total_commission: cn(take(feePre + feePost)),
    total_commission_plus_tcs_tds_deduction: cn(take(abs(cPost) + abs(cPre) + abs(tcsPost) + abs(tdsPost) + abs(tcsPre) + abs(tdsPre))),
    total_logistics_deduction: cn(r5(-L)), shipping_fee: cn(r5(shipped)), fixed_fee: cn(r5(fixed)),
    pick_and_pack_fee: cn(r5(opt('pick_and_pack_fees_postpaid') + opt('pick_and_pack_fees_prepaid'))),
    payment_gateway_fee: cn(abs(gateway) < 0.001 ? 0 : gateway), total_tax_on_logistics: cn(r5(L - L / 1.18)),
    article_level: cid(r.article_level), shipment_zone_classification: ct(r.shipment_zone_classification),
    customer_paid_amt: cn(x('customer_paid_amount')),
    total_expected_settlement: cn(r5(ePost + ePre)), total_settlement: cn(r5(ePost + ePre)), total_actual_settlement: cn(r5(sPost + sPre)),
    amount_pending_settlement: cn(r5(x('amount_pending_settlement_postpaid') + x('amount_pending_settlement_prepaid'))),
    prepaid_commission_deduction: moneyPre ? cn(take(abs(cPre) + abs(tcsPre) + abs(tdsPre))) : fwd ? z : null,
    prepaid_logistics_deduction: moneyPre ? cn(r5(-abs(lPre))) : null, prepaid_payment: cn(round(sign * pPre, 3)),
    postpaid_commission_deduction: moneyPost ? cn(take(abs(cPost) + abs(tcsPost) + abs(tdsPost))) : fwd ? z : null,
    postpaid_logistics_deduction: moneyPost ? cn(r5(-abs(lPost))) : null, postpaid_payment: cn(round(sign * pPost, 3)),
    settlement_date_prepaid_comm_deduction: cd(dPre), settlement_date_prepaid_logistics_deduction: cd(dPre), settlement_date_prepaid_payment: cd(dPre),
    settlement_date_postpaid_comm_deduction: cd(dPost), settlement_date_postpaid_logistics_deduction: cd(dPost), settlement_date_postpaid_payment: cd(dPost),
    bank_utr_no_prepaid_comm_deduction: utrPre, bank_utr_no_prepaid_logistics_deduction: utrPre, bank_utr_no_prepaid_payment: utrPre,
    bank_utr_no_postpaid_comm_deduction: utrPost, bank_utr_no_postpaid_logistics_deduction: utrPost, bank_utr_no_postpaid_payment: utrPost,
    postpaid_amount_other: z, prepaid_amount_other: z, shipping_amount: z, gift_amount: z,
    additional_amount: cn(x('platform_discount')), cess_amount: z, taxable_amount: cn(taxable),
    igst_rate: cn(inter ? rate : 0), cgst_rate: cn(inter ? 0 : rate / 2), sgst_rate: cn(inter ? 0 : rate / 2), cess_rate: z,
    tcs_igst_rate: cn(inter ? 0.5 : 0), tcs_sgst_rate: cn(inter ? 0 : 0.25), tcs_cgst_rate: cn(inter ? 0 : 0.25), tds_rate: cn(0.1),
    brand: ct(r.brand), gender: ct(r.gender), brand_type: cs('External'), article_type: ct(r.article_type), supply_type: cs('ON_HAND'),
    try_and_buy_purchase: cb(false), customer_name: cs('**********'), customer_delivery_pin_code: cid(r.delivery_pin_code),
    seller_gstn: ct(r.seller_gst), seller_name: null, myntra_gstn: cs('29AAECM9636P1ZJ'),
    shipping_city: ct(r.shipping_city), shipping_pin_code: cid(r.shipping_pin_code), shipping_state: ct(r.shipping_state),
    shipping_state_code: stateCode(r.shipping_state),
    prepaid_commission_percentage: side(fwd && onPre, cn(pct)), prepaid_minimum_commission: side(onPre, z),
    prepaid_platform_fees: cn(feePre), prepaid_total_commission: cn(fwd ? -feePre : cPre),
    prepaid_ship_commission_charge: z, prepaid_gift_commission_charge: z, prepaid_cod_commission_charge: z,
    prepaid_cart_discount: side(onPre, cn(discount)), prepaid_coupon_discount: side(onPre, coupon),
    postpaid_commission_percentage: side(fwd && onPost, cn(pct)), postpaid_minimum_commission: side(onPost, z),
    postpaid_platform_fees: cn(feePost), postpaid_total_commission: cn(fwd ? -feePost : cPost),
    postpaid_ship_commission_charge: z, postpaid_gift_commission_charge: z, postpaid_cod_commission_charge: z,
    postpaid_cart_discount: side(onPost, cn(discount)), postpaid_coupon_discount: side(onPost, coupon),
    seller_order_id: ct(r.seller_order_id), return_id: null,
    tcs_amount_prepaid: cn(tcsPre), tcs_amount_postpaid: cn(tcsPost), tds_amount_prepaid: cn(tdsPre), tds_amount_postpaid: cn(tdsPost),
    seller_tier: ct(r.seller_tier),
    techEnablement_prepaid: cn(opt('tech_enablement_charges_prepaid')), techEnablement_postpaid: cn(opt('tech_enablement_charges_postpaid')),
    airLogistics_prepaid: z, airLogistics_postpaid: z,
    royaltyCharges_prepaid: cn(opt('royalty_charges_prepaid')), royaltyCharges_postpaid: cn(opt('royalty_charges_postpaid')),
    royaltyPercent_prepaid: cn(opt('royalty_percent')), royaltyPercent_postpaid: cn(opt('royalty_percent')),
    marketingCharges_prepaid: z, marketingCharges_postpaid: z, marketingPercent_prepaid: z, marketingPercent_postpaid: z,
    marketingContribution_prepaid: cs('NA'), marketingContribution_postpaid: cs('NA'),
    forwardAdditionalCharges_prepaid: cn(opt('additional_charges_prepaid')), forwardAdditionalCharges_postpaid: cn(opt('additional_charges_postpaid')),
    commission_discount: cn(r5(opt('commission_discount_postpaid') + opt('commission_discount_prepaid'))),
    sjit_incentive_amount: cn(r5(opt('sjit_incentive_postpaid') + opt('sjit_incentive_prepaid'))),
    commission_base_amount: null, commission_tax_amount: null,
  };
  cells.reverseAdditionalCharges_prepaid = cells.forwardAdditionalCharges_prepaid;
  cells.reverseAdditionalCharges_postpaid = cells.forwardAdditionalCharges_postpaid;
  const moved = pPre !== W || pPost !== V;
  return { cells, settled: [{ day: dPre, amount: sPre }, { day: dPost, amount: sPost }], moved, extra: extras.some(v => v !== 0) };
}
