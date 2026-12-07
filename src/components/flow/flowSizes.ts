// Sizes in Flow (owner, 7 Dec 2026: "we also know that for that SKU is
// stitched and have sizes or it is semi-stitch or unstitched"). The master
// sheet says it for every SKU: a stitched design lists its sizes (XS, S, M…),
// a semi-stitched or unstitched one has none. Where a design has sizes, QC
// receipts and Ready stock lots are entered size by size; where it has none,
// there is one quantity box and nothing else to fill.
import { useProductCatalog, resolveSku } from '../../hooks/useProductCatalog';
import { canonicalComponent } from '../../lib/componentNames';

export interface SkuSizes {
  /** The design's sizes in the sheet's order; empty for semi-stitched / unstitched. */
  sizes: string[];
  /** One line for the screen and the stock note: "Stitched · XS, S, M" or "SEMI-STITCHED · no sizes". '' when the SKU is not in the sheet. */
  label: string;
  /** The pieces one set is made of, from the sheet's INCLUDES (LEHENGA, BLOUSE, DUPATTA); empty when not known. */
  parts: string[];
}

export function useSkuSizes(sku: string | null | undefined): SkuSizes {
  const { index } = useProductCatalog();
  const p = sku ? resolveSku(index, sku)?.product : undefined;
  if (!p) return { sizes: [], label: '', parts: [] };
  const sizes = p.sizes.map(s => s.trim().toUpperCase()).filter(Boolean);
  const parts = [...new Set(p.includes.map(canonicalComponent).filter(Boolean))];
  return { sizes, parts, label: sizes.length ? `Stitched · ${sizes.join(', ')}` : `${(p.size || 'No sizes').trim().toUpperCase()} · no sizes` };
}

/** What is typed in the size boxes: size → text. The key '' is "no size". */
export type SizeDraft = Record<string, string>;
export interface SizeLot { size: string | null; qty: number }

/** The boxes that hold a quantity above zero. */
export const sizeLots = (d: SizeDraft): SizeLot[] => Object.entries(d)
  .map(([size, v]) => ({ size: size || null, qty: Math.round(parseFloat(v) * 1000) / 1000 }))
  .filter(l => l.qty > 0);

/** "S 4 · M 8 · no size 2" for rows that carry a size, in the design's size order. '' when nothing has a size. */
export function bySize(rows: { size: string | null; qty: number | string }[], order: string[]): string {
  const m = new Map<string, number>();
  for (const r of rows) { const k = (r.size || '').trim().toUpperCase(); m.set(k, Math.round(((m.get(k) || 0) + Number(r.qty)) * 1000) / 1000); }
  if (![...m.keys()].some(Boolean)) return '';
  const keys = [...order.filter(s => m.has(s)), ...[...m.keys()].filter(k => k && !order.includes(k)).sort(), ...(m.has('') ? [''] : [])];
  return keys.map(k => `${k || 'no size'} ${Number(m.get(k)).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`).join(' · ');
}

/** The pipeline's size plan as it is kept on the pipeline: "S 6 · M 9 · L 10". */
export const fmtSplit = (d: SizeDraft, order: string[]): string =>
  bySize(sizeLots(d).filter(l => l.size).map(l => ({ size: l.size, qty: l.qty })), order);

/** Read a size plan back ("S 6 · M 9", "S-4 M-8", "38:4, 40:6"). With the design's sizes given, only those are kept. */
export function parseSplit(text: string | null | undefined, sizes: string[] = []): SizeLot[] {
  const out: SizeLot[] = [];
  for (const m of (text || '').toUpperCase().matchAll(/([A-Z0-9]{1,5})\s*[-:=\s]\s*(\d+(?:\.\d+)?)/g)) {
    if (sizes.length && !sizes.includes(m[1])) continue;
    if (!out.some(o => o.size === m[1])) out.push({ size: m[1], qty: Number(m[2]) });
  }
  return out;
}
