// Myntra File Convertor: the column order of the old PG files (read from the owner's June files) and
// their settlement-date columns. "@settlement" stands for the 31 date columns: one
// Settlement_on_YYYY_MM_DD per day of the month money was settled (from both sheets, so the two
// files carry the same dates, as the old ones did), then SettlementOn{n}_ fillers up to 31.
import { dayKey } from './myntraCells';
import type { Kind } from './myntraRead';

const SHARED_HEAD = 'order_release_id order_line_id return_type return_date packing_date delivery_date ecommerce_portal_name sku_code '
  + 'invoice_number packet_id hsn_code product_tax_category currency seller_product_amount postpaid_amount prepaid_amount mrp '
  + 'total_discount_amount';
const MIDDLE = 'total_tax_rate igst_amount cgst_amount sgst_amount tcs_amount tds_amount commission_percentage minimum_commission '
  + 'platform_fees total_commission total_commission_plus_tcs_tds_deduction total_logistics_deduction shipping_fee fixed_fee '
  + 'pick_and_pack_fee payment_gateway_fee total_tax_on_logistics article_level shipment_zone_classification customer_paid_amt';
const SETTLEMENT = 'total_actual_settlement amount_pending_settlement prepaid_commission_deduction prepaid_logistics_deduction '
  + 'prepaid_payment postpaid_commission_deduction postpaid_logistics_deduction postpaid_payment '
  + 'settlement_date_prepaid_comm_deduction settlement_date_prepaid_logistics_deduction settlement_date_prepaid_payment '
  + 'settlement_date_postpaid_comm_deduction settlement_date_postpaid_logistics_deduction settlement_date_postpaid_payment '
  + 'bank_utr_no_prepaid_comm_deduction bank_utr_no_prepaid_logistics_deduction bank_utr_no_prepaid_payment '
  + 'bank_utr_no_postpaid_comm_deduction bank_utr_no_postpaid_logistics_deduction bank_utr_no_postpaid_payment @settlement '
  + 'postpaid_amount_other prepaid_amount_other shipping_amount gift_amount additional_amount cess_amount taxable_amount igst_rate '
  + 'cgst_rate sgst_rate cess_rate tcs_igst_rate tcs_sgst_rate tcs_cgst_rate tds_rate brand gender brand_type article_type '
  + 'supply_type try_and_buy_purchase customer_name customer_delivery_pin_code seller_gstn seller_name myntra_gstn shipping_city '
  + 'shipping_pin_code shipping_state shipping_state_code prepaid_commission_percentage prepaid_minimum_commission '
  + 'prepaid_platform_fees prepaid_total_commission prepaid_ship_commission_charge prepaid_gift_commission_charge '
  + 'prepaid_cod_commission_charge prepaid_cart_discount prepaid_coupon_discount postpaid_commission_percentage '
  + 'postpaid_minimum_commission postpaid_platform_fees postpaid_total_commission postpaid_ship_commission_charge '
  + 'postpaid_gift_commission_charge postpaid_cod_commission_charge postpaid_cart_discount postpaid_coupon_discount seller_order_id';
const ROYALTY = 'royaltyCharges_prepaid royaltyCharges_postpaid royaltyPercent_prepaid royaltyPercent_postpaid '
  + 'marketingCharges_prepaid marketingCharges_postpaid marketingPercent_prepaid marketingPercent_postpaid '
  + 'marketingContribution_prepaid marketingContribution_postpaid';
const TAIL = 'commission_discount sjit_incentive_amount commission_base_amount commission_tax_amount';
const TAX_SPLIT = 'tcs_amount_prepaid tcs_amount_postpaid tds_amount_prepaid tds_amount_postpaid seller_tier';

/** The old file's headers in order (165 for a sale, 162 for a return), with "@settlement" in place
 *  of the date columns. */
export const LAYOUT: Record<Kind, string[]> = {
  fwd: [SHARED_HEAD, 'shipping_case', MIDDLE, 'total_expected_settlement', SETTLEMENT, TAX_SPLIT,
    'techEnablement_prepaid techEnablement_postpaid airLogistics_prepaid airLogistics_postpaid', ROYALTY,
    'forwardAdditionalCharges_prepaid forwardAdditionalCharges_postpaid', TAIL].join(' ').split(' '),
  rev: [SHARED_HEAD, 'shipping_case_s', MIDDLE, 'total_settlement', SETTLEMENT, 'return_id', TAX_SPLIT, ROYALTY,
    'reverseAdditionalCharges_prepaid reverseAdditionalCharges_postpaid', TAIL].join(' ').split(' '),
};

export const DATE_COLUMNS = 31;
const MONTHS = ['JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE', 'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER'];

export interface SettleMonth { month: string; name: string; days: string[] }

/** The month most of the money was settled in, and its settlement days in order. Money settled on a
 *  day outside that month gets no column, as in the old files (its total still counts). */
export function settleMonth(days: number[]): SettleMonth | null {
  const keys = days.map(dayKey);
  const count = new Map<string, number>();
  keys.forEach(k => count.set(k.slice(0, 7), (count.get(k.slice(0, 7)) || 0) + 1));
  let month = '', best = 0;
  count.forEach((n, m) => { if (n > best || (n === best && m > month)) { best = n; month = m; } });
  if (!month) return null;
  const inMonth = [...new Set(keys.filter(k => k.startsWith(month)))].sort();
  return { month, name: MONTHS[Number(month.slice(5, 7)) - 1], days: inMonth.slice(0, DATE_COLUMNS) };
}

/** The 31 date-column headers for the month's settlement days. */
export function dateHeads(days: string[]): string[] {
  const heads = days.map(d => `Settlement_on_${d.replace(/-/g, '_')}`);
  for (let n = days.length; heads.length < DATE_COLUMNS; n++) heads.push(`SettlementOn${n}_`);
  return heads;
}
