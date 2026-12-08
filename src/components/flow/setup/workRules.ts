// "Which pieces get work" (canvas board "Admin: which pieces are cut and
// stitched"). A design's kind (the sheet's category), its type (stitched,
// semi-stitched, unstitched) and its pieces come from the master sheet; the
// rule says for each piece whether it is cut and stitched here, only
// stitched, or gets no work (it goes straight to QC from the store). The
// rules only decide the cards a NEW pipeline opens with — admin can still
// change any card on the pipeline screen. Kept as one row in app_settings.
import { supabase } from '../../../lib/supabase';
import { canonicalComponent } from '../../../lib/componentNames';
import type { Product } from '../../../hooks/useProductCatalog';
import type { FlowPerson } from '../../../types/flow';
import type { SizeLot } from '../flowSizes';

export type Work = 'both' | 'stitch' | 'none';
export type GType = 'stitched' | 'semi' | 'unstitched';
export const WORKS: Work[] = ['both', 'stitch', 'none'];
export const WORK_LABEL: Record<Work, string> = { both: 'Cut + stitch', stitch: 'Stitch only', none: 'No work' };
export const TYPES: GType[] = ['stitched', 'semi', 'unstitched'];
export const TYPE_LABEL: Record<GType, string> = { stitched: 'Stitched', semi: 'Semi-stitched', unstitched: 'Unstitched' };
/** kind (capitals) → type → piece (capitals) → what is done to it. Only what admin set; the rest follows the defaults. */
export type Rules = Record<string, Partial<Record<GType, Record<string, Work>>>>;
const KEY = 'flow_work_rules';

// The defaults: as drawn on the canvas for the two kinds it shows; everything else is cut and stitched.
const DRAWN: Rules = {
  'LEHENGA CHOLI': { semi: { LEHENGA: 'stitch', BLOUSE: 'none', DUPATTA: 'none' }, unstitched: { LEHENGA: 'stitch', BLOUSE: 'none', DUPATTA: 'none' } },
  SAREE: { unstitched: { SAREE: 'stitch', BLOUSE: 'none' } },
};
const up = (s: string | null | undefined) => (s || '').trim().toUpperCase();
export const workOf = (rules: Rules, kind: string, type: GType, piece: string): Work =>
  rules[kind]?.[type]?.[piece] ?? DRAWN[kind]?.[type]?.[piece] ?? 'both';
/** A design's type from the sheet: sizes listed = stitched; otherwise the sheet's own word. */
export const typeOf = (p: Pick<Product, 'sizes' | 'size'>): GType => (p.sizes.length ? 'stitched' : /semi/i.test(p.size || '') ? 'semi' : 'unstitched');
export const kindOf = (p: Pick<Product, 'category'>): string => up(p.category);
export const piecesOf = (p: Pick<Product, 'includes'>): string[] => [...new Set(p.includes.map(canonicalComponent).filter(Boolean))];

export async function loadRules(): Promise<Rules> {
  const { data, error } = await supabase.from('app_settings').select('value').eq('key', KEY).maybeSingle();
  if (error) throw error;
  const v = data?.value;
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Rules) : {};
}
export async function saveRules(rules: Rules): Promise<void> {
  const { error } = await supabase.from('app_settings').upsert({ key: KEY, value: rules, updated_at: new Date().toISOString() }, { onConflict: 'key' });
  if (error) throw error;
}

/** What a new pipeline opens with: a cutting card for each piece that is cut and a stitching card for each piece that
 *  is stitched, one for each size of the plan, with no name yet — and the set's pieces for the QC step. No design in
 *  the sheet, or no quantity yet = no cards (as before). */
export function cardsFor(rules: Rules, p: Pick<Product, 'category' | 'sizes' | 'size' | 'includes'> | undefined, plan: SizeLot[], pieces: number | null): { cut_cards: FlowPerson[]; stitch_cards: FlowPerson[]; parts: string[] } {
  if (!p) return { cut_cards: [], stitch_cards: [], parts: [] };
  const parts = piecesOf(p), kind = kindOf(p), type = typeOf(p);
  const lots = plan.length ? plan : pieces ? [{ size: null, qty: pieces }] : [];
  const cards = (c: string): FlowPerson[] => lots.map(l => ({ name: '', planned: l.qty, done: 0, ...(l.size ? { size: l.size } : {}), component: c }));
  return {
    parts,
    cut_cards: parts.filter(c => workOf(rules, kind, type, c) === 'both').flatMap(cards),
    stitch_cards: parts.filter(c => workOf(rules, kind, type, c) !== 'none').flatMap(cards),
  };
}
