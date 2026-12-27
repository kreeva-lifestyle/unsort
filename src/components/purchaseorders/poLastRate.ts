// The last price a vendor was paid for a fabric (owner, 9 Dec 2026: "When
// supplier and fabric matches suggest its old price. Only check for last PO
// which matches both thing. If user does-not select the suggestion. Then as
// last price receive in PO summary popup."). po_vendor_last_rates gives one
// vendor's priced fabrics, each as on the latest order that priced it. The
// order form reads it once per vendor and offers the matching rate under a
// line (POLastRate: one tap, nothing is typed in by itself); the order's
// pop-up reads it for the orders raised before that one and shows it on a
// line whose own rate is empty or different. Most older orders carry no rate
// (it is often first typed while receiving), so "the last order" is the last
// one that has a rate for that fabric. Best effort: without the answer both
// screens work as they did.
// A MATERIAL order works differently (owner, 27 Dec 2026: "If material is
// selected and sku is entered the price should be checked for last PO and
// item for that particular SKU"): po_sku_last_rates gives, for the designs on
// the order, each priced material item as on the latest material order of
// that design, from any vendor (useSkuLastRates / lastRateForItem).
import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { logSwallowed } from '../../lib/errorLogger';
import { sameFabric, skuKey } from './poSkuHistory';
import { unitOf } from './poStats';

/** `sku_key` and `vendor_name` come only with a material item's price (po_sku_last_rates): the design it is for, and who
 *  supplied it — not always the vendor of the order on screen. */
export interface LastRate { item_name: string; fabric_code: string | null; unit: string | null; rate: number; po_number: number; po_date: string | null; sku_key?: string; vendor_name?: string | null }
type Line = { item_name: string; fabric_code?: string | null; unit?: string | null };

const letters = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/** One vendor's priced fabrics, newest first; null while there is no vendor, while it loads, or when the look-up failed.
 *  `beforePo`: only orders raised before that order count (its own pop-up, or the form editing it). */
export function useVendorLastRates(vendor: { id: string | null; name: string }, beforePo?: string | null): LastRate[] | null {
  const { id, name } = vendor;
  // A name still being typed is looked up only once it is long enough, and after a pause in the typing.
  const key = id || letters(name).length >= 3 ? `${id ?? ''}|${letters(name)}|${beforePo ?? ''}` : '';
  const [got, setGot] = useState<{ key: string; rows: LastRate[] } | null>(null);
  useEffect(() => {
    if (!key) return;
    let alive = true;
    const t = window.setTimeout(() => {
      void supabase.rpc('po_vendor_last_rates', { p_vendor_id: id, p_vendor_name: name, p_before_po: beforePo ?? null }).then(({ data, error }) => {
        if (!alive) return;
        if (error) { logSwallowed('PO last price of a vendor', error); return; }
        setGot({ key, rows: ((data as LastRate[] | null) ?? []).map(r => ({ ...r, rate: Number(r.rate) })) });
      });
    }, id ? 0 : 450);
    return () => { alive = false; window.clearTimeout(t); };
  }, [key, id, name, beforePo]);
  // Rows read for another vendor are never shown under this one.
  return got && got.key === key ? got.rows : null;
}

/** The vendor's newest price for this line's fabric in the line's unit ("Meter" = "m"). A line with no unit yet takes the
 *  newest in any unit: the price is shown with its own unit. */
export function lastRateFor(rows: LastRate[] | null, line: Line): LastRate | null {
  if (!rows) return null;
  const unit = (line.unit ?? '').trim() ? unitOf(line.unit) : null;
  return rows.find(r => sameFabric(line, r) && (unit === null || unitOf(r.unit) === unit)) ?? null;
}

/** The designs on an order's material lines: the priced items of each, newest first; null while there is none, while it
 *  loads, or when the look-up failed. `beforePo`: only orders raised before that order count. */
export function useSkuLastRates(skus: string[], beforePo?: string | null): LastRate[] | null {
  const keys = [...new Set(skus.map(skuKey).filter(k => k.length >= 3))].sort();
  const key = keys.length ? `${keys.join(',')}|${beforePo ?? ''}` : '';
  const [got, setGot] = useState<{ key: string; rows: LastRate[] } | null>(null);
  useEffect(() => {
    if (!key) return;
    let alive = true;
    // After a pause in the typing of a SKU.
    const t = window.setTimeout(() => {
      void supabase.rpc('po_sku_last_rates', { p_skus: key.split('|')[0].split(','), p_before_po: beforePo ?? null }).then(({ data, error }) => {
        if (!alive) return;
        if (error) { logSwallowed('PO last price of a material item', error); return; }
        setGot({ key, rows: ((data as LastRate[] | null) ?? []).map(r => ({ ...r, fabric_code: null, rate: Number(r.rate) })) });
      });
    }, 450);
    return () => { alive = false; window.clearTimeout(t); };
  }, [key, beforePo]);
  // Rows read for other designs are never shown.
  return got && got.key === key ? got.rows : null;
}

/** A material line's last price: the same design and the same item (letters and digits, case ignored), in the line's unit;
 *  a line with no unit yet takes the newest in any unit, shown with its own unit. */
export function lastRateForItem(rows: LastRate[] | null, line: Line & { sku?: string | null }): LastRate | null {
  const sku = skuKey(line.sku ?? ''), item = letters(line.item_name);
  if (!rows || !sku || !item) return null;
  const unit = (line.unit ?? '').trim() ? unitOf(line.unit) : null;
  return rows.find(r => r.sku_key === sku && letters(r.item_name) === item && (unit === null || unitOf(r.unit) === unit)) ?? null;
}

/** A rate against the last price: how far apart (₹, and % of the last price). Null when there is no rate to compare. */
export function rateGap(rate: number | null | undefined, last: number): { diff: number; pct: number } | null {
  const r = rate == null ? NaN : Number(rate);
  if (!(r > 0)) return null;
  const diff = Math.round((r - last) * 100) / 100;
  return { diff, pct: last > 0 ? Math.abs(diff / last) * 100 : 0 };
}
