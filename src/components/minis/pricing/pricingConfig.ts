// Price Projector configuration — app-wide, kept in app_settings (key/jsonb)
// like print_mode and costing_top_subs, edited in Settings → Pricing.
// Loading always returns a fully-shaped config: anything missing or
// malformed in the stored JSON falls back to a default, so the math never
// sees undefined.
import { supabase } from '../../../lib/supabase';

export interface Threshold { minMarginPct: number | null; maxCost: number | null }
export interface PricingThresholds { default: Threshold; byCategory: Record<string, Threshold> }
export interface PricingDefaults { profit: { pct: number; fixed: number } }
/** Product Costing: what every NEW sheet starts with (Settings → Pricing). */
export interface CostingDefaults { maintenancePct: number }
// The Settings stitching cost heads are gone (owner, 27 Dec 2026: "Removing stitching costing head from setting its
// unnecessary feature"): every costing sheet carries its own cutting, stitching, thread, ironing and packing lines, so
// the heads counted that labour a second time. The old app_settings row (pricing_stitching) is no longer read.
export interface PricingConfig { thresholds: PricingThresholds; defaults: PricingDefaults; costing: CostingDefaults }

export const PRICING_KEYS = { thresholds: 'pricing_thresholds', defaults: 'pricing_defaults', costing: 'costing_defaults' } as const;

export const emptyConfig = (): PricingConfig => ({
  thresholds: { default: { minMarginPct: null, maxCost: null }, byCategory: {} },
  defaults: { profit: { pct: 0, fixed: 0 } },
  costing: { maintenancePct: 0 },
});

const n = (v: unknown, fallback = 0): number => { const x = Number(v); return Number.isFinite(x) ? x : fallback; };
const nOrNull = (v: unknown): number | null => (v === null || v === undefined || v === '' ? null : Number.isFinite(Number(v)) ? Number(v) : null);

const normThreshold = (v: unknown): Threshold => {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  return { minMarginPct: nOrNull(o.minMarginPct), maxCost: nOrNull(o.maxCost) };
};
export const normalizeThresholds = (v: unknown): PricingThresholds => {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const by = (o.byCategory && typeof o.byCategory === 'object' ? o.byCategory : {}) as Record<string, unknown>;
  const byCategory: Record<string, Threshold> = {};
  for (const [k, t] of Object.entries(by)) { const key = k.trim().toUpperCase(); if (key) byCategory[key] = normThreshold(t); }
  return { default: normThreshold(o.default), byCategory };
};
export const normalizeDefaults = (v: unknown): PricingDefaults => {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const p = (o.profit && typeof o.profit === 'object' ? o.profit : {}) as Record<string, unknown>;
  return { profit: { pct: n(p.pct), fixed: n(p.fixed) } };
};

export const normalizeCosting = (v: unknown): CostingDefaults => {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const p = n(o.maintenancePct);
  return { maintenancePct: p >= 0 && p <= 500 ? p : 0 };
};

export async function loadPricingConfig(): Promise<{ config: PricingConfig; error: unknown }> {
  const { data, error } = await supabase.from('app_settings').select('key, value').in('key', Object.values(PRICING_KEYS));
  const cfg = emptyConfig();
  if (error) return { config: cfg, error };
  for (const row of data || []) {
    if (row.key === PRICING_KEYS.thresholds) cfg.thresholds = normalizeThresholds(row.value);
    if (row.key === PRICING_KEYS.defaults) cfg.defaults = normalizeDefaults(row.value);
    if (row.key === PRICING_KEYS.costing) cfg.costing = normalizeCosting(row.value);
  }
  return { config: cfg, error: null };
}

export async function savePricingKey(key: string, value: unknown): Promise<{ error: unknown }> {
  const { error } = await supabase.from('app_settings').upsert({ key, value, updated_at: new Date().toISOString() }, { onConflict: 'key' });
  return { error };
}

