// Price Projector arithmetic — pure, no React, no Supabase, harness-tested.
//
// cost/pc = fabric + material + jobwork + maintenance
//   fabric / material / jobwork : the costing sheet's own lines, split by each
//                        line's label (owner, 27 Dec 2026: Fabric / Material /
//                        Jobwork, costingKinds.ts). A line with no label keeps
//                        the old rule: Meter/Yard is fabric, the rest material.
//   maintenance        : the sheet's maintenance % on the whole make (owner's rule)
// The Settings stitching heads that used to be added on top are gone (owner,
// 27 Dec 2026): they counted the sheet's own labour lines a second time.
// target price (ex GST) = (cost + fixed profit) / (1 − profit% / 100)
// margin% = (price − cost) / price   ← margin on price, as the costing hero shows
import { CostingProduct, CostingSub, num, subCost, selectedSupplier } from '../costing/costingModel';
import type { PricingConfig, Threshold } from './pricingConfig';

export interface ProductPricing {
  profit?: { pct?: number | null; fixed?: number | null };
  thresholds?: { minMarginPct?: number | null; maxCost?: number | null };
}
export interface PricedProduct extends CostingProduct { category?: string | null; pricing?: ProductPricing | null }

const FABRIC_UNITS: Record<string, number> = { meter: 1, metre: 1, yard: 0.9144 };
const r2 = (x: number) => Math.round(x * 100) / 100;
export const isFabricSub = (s: CostingSub) => (s.kind ? s.kind === 'fabric' : (s.unit || '').trim().toLowerCase() in FABRIC_UNITS);
export const isJobworkSub = (s: CostingSub) => s.kind === 'jobwork';
const metersOf = (s: CostingSub) => num(s.qty) * (FABRIC_UNITS[(s.unit || '').trim().toLowerCase()] ?? 0);

export interface CostBreakdown {
  fabric: number; material: number; jobwork: number; fabricMeters: number;
  maintenancePct: number; maintenance: number;
  costPerPc: number;
}

export function costBreakdown(p: PricedProduct): CostBreakdown {
  const subs = p.components.flatMap(c => c.subs);
  const fabric = r2(subs.filter(isFabricSub).reduce((t, s) => t + subCost(s), 0));
  const jobwork = r2(subs.filter(isJobworkSub).reduce((t, s) => t + subCost(s), 0));
  const material = r2(subs.filter(s => !isFabricSub(s) && !isJobworkSub(s)).reduce((t, s) => t + subCost(s), 0));
  const fabricMeters = r2(subs.filter(isFabricSub).reduce((t, s) => t + metersOf(s), 0));
  const maintenancePct = num(p.maintenance_pct);
  // Maintenance is a share of the whole make — fabric, material and jobwork.
  const maintenance = r2((fabric + material + jobwork) * maintenancePct / 100);
  return { fabric, material, jobwork, fabricMeters, maintenancePct, maintenance, costPerPc: r2(fabric + material + jobwork + maintenance) };
}

/** Indian GST slab for garments (owner's rule, same as the rate card):
 *  ≤ ₹2,500 → 5%, above → 18%. */
export const GST_BOUNDARY = 2500;
export const gstPct = (exc: number) => (exc > GST_BOUNDARY ? 18 : 5);
export const incGst = (exc: number) => r2(exc * (1 + gstPct(exc) / 100));

export const targetPrice = (costPerPc: number, profit: { pct: number; fixed: number }): number => {
  const pct = Math.min(Math.max(num(profit.pct), 0), 95);
  return r2((costPerPc + Math.max(num(profit.fixed), 0)) / (1 - pct / 100));
};

/** Product override beats the category default beats the global default. */
export function resolveThreshold(cfg: PricingConfig, category: string | null | undefined, override?: ProductPricing['thresholds']): Threshold & { source: 'product' | 'category' | 'default' | 'none' } {
  const cat = (category || '').trim().toUpperCase();
  const pick = (t: { minMarginPct?: number | null; maxCost?: number | null } | undefined, src: 'product' | 'category' | 'default') =>
    t && (t.minMarginPct != null || t.maxCost != null) ? { minMarginPct: t.minMarginPct ?? null, maxCost: t.maxCost ?? null, source: src } : null;
  return pick(override, 'product') || pick(cat ? cfg.thresholds.byCategory[cat] : undefined, 'category') || pick(cfg.thresholds.default, 'default')
    || { minMarginPct: null, maxCost: null, source: 'none' };
}

export type PriceStatus = 'ok' | 'below_margin' | 'over_cost' | 'no_price';
export interface Projection {
  breakdown: CostBreakdown;
  profit: { pct: number; fixed: number };
  target: { exc: number; gstPct: number; inc: number };
  price: number | null; priceSource: 'sheet' | 'catalog' | 'none';
  profitAmount: number | null; marginPct: number | null;
  threshold: ReturnType<typeof resolveThreshold>;
  status: PriceStatus;
}

export function project(p: PricedProduct, cfg: PricingConfig, catalogPriceExc?: number | null): Projection {
  const breakdown = costBreakdown(p);
  const profit = { pct: num(p.pricing?.profit?.pct ?? cfg.defaults.profit.pct), fixed: num(p.pricing?.profit?.fixed ?? cfg.defaults.profit.fixed) };
  const exc = targetPrice(breakdown.costPerPc, profit);
  // The master sheet's PRICE EXC GST is the final selling price whenever it
  // exists (owner's rule) — the sheet's own value only fills in for designs
  // the master has no price for.
  const sheetPrice = num(p.selling_price);
  const master = catalogPriceExc && catalogPriceExc > 0 ? catalogPriceExc : null;
  const price = master ?? (sheetPrice > 0 ? sheetPrice : null);
  const priceSource = master ? 'catalog' : price ? 'sheet' : 'none';
  const profitAmount = price === null ? null : r2(price - breakdown.costPerPc);
  const marginPct = price === null || price <= 0 ? null : r2((price - breakdown.costPerPc) / price * 100);
  const threshold = resolveThreshold(cfg, p.category, p.pricing?.thresholds);
  let status: PriceStatus = price === null ? 'no_price' : 'ok';
  if (threshold.maxCost != null && breakdown.costPerPc > threshold.maxCost) status = 'over_cost';
  else if (status === 'ok' && threshold.minMarginPct != null && marginPct != null && marginPct < threshold.minMarginPct) status = 'below_margin';
  return { breakdown, profit, target: { exc, gstPct: gstPct(exc), inc: incGst(exc) }, price, priceSource, profitAmount, marginPct, threshold, status };
}

/** Selected-supplier rate of a sub, exposed for the suggestions engine. */
export const subRate = (s: CostingSub) => num(selectedSupplier(s)?.rate);
