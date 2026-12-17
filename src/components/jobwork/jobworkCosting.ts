// What a SKU's costing sheet can fill in on a new job: the component being
// sent (TOP / LEHANGA / DUPATTA…), the labour lines that price outside work
// (JOBWORK ₹523, HANDWORK ₹560…) as one-tap rate suggestions, and the
// physical materials of that component with their usage per piece.
import { selectedSupplier, num, type CostingComponent } from '../minis/costing/costingModel';
import { coversComponent } from '../../lib/componentNames';
import type { MaterialDraft } from './jobworkApi';

const LABOUR = /job\s*work|hand\s*work|embroid|print|dye|dyeing|cut\s*work|aari|zari|sequin|mirror|smock/i;
const PHYSICAL_UNITS = new Set(['Meter', 'Yard', 'Kg', 'Gram']);

export interface RateHint { label: string; rate: number }

/** Each component's stitch rate from the costing sheet (owner, 17 Dec 2026), for an embroidery job to check its prices against. */
export const stitchRates = (components: CostingComponent[] | null | undefined): RateHint[] =>
  (components ?? []).filter(c => c.name.trim() && num(c.stitch_rate) > 0).map(c => ({ label: c.name.trim(), rate: num(c.stitch_rate) }));
/** The stitch rate a sub-component named like a costing component stands for ("Blouse" ↔ BLOUSE, "Lehenga" ↔ lehanga). */
export const stitchFor = (rates: RateHint[], name: string): RateHint | undefined => (name.trim() ? rates.find(r => coversComponent(r.label, name)) : undefined);

export const componentNames = (components: CostingComponent[]): string[] =>
  [...new Set(components.map(c => c.name.trim()).filter(Boolean))];

// Spelling-tolerant: the chip says LEHENGA or BOTTOM (master sheet), the costing says "lehanga" or PANT.
// A job can send several pieces ("LEHENGA, BLOUSE"): each one named is looked up.
const findComps = (components: CostingComponent[], names: string): CostingComponent[] => {
  const out: CostingComponent[] = [];
  for (const name of names.split(',').map(s => s.trim()).filter(Boolean)) {
    const c = components.find(x => coversComponent(x.name, name));
    if (c && !out.includes(c)) out.push(c);
  }
  return out;
};

/** Outside-work lines of the component(s), e.g. "JOBWORK ₹523" — with two pieces each line says whose it is. */
export function rateHints(components: CostingComponent[], comp: string): RateHint[] {
  const cs = findComps(components, comp);
  return cs.flatMap(c => c.subs
    .filter(s => LABOUR.test(s.name) && !/material/i.test(s.name))
    .map(s => ({ label: (cs.length > 1 ? `${c.name.trim().toUpperCase()} ` : '') + s.name.trim(), rate: Math.round(num(s.qty || 1) * num(selectedSupplier(s)?.rate) * 100) / 100 }))
    .filter(h => h.rate > 0));
}

/** Fabric-type lines of the component(s) with their usage per piece. */
export function materialHints(components: CostingComponent[], comp: string): MaterialDraft[] {
  return findComps(components, comp).flatMap(c => c.subs
    .filter(s => s.name.trim() && PHYSICAL_UNITS.has(s.unit))
    .map(s => ({ name: s.name.trim(), unit: s.unit, per_piece: num(s.qty) > 0 ? String(num(s.qty)) : '' })));
}

/** The rows a component tap leaves on a new job: the fabric lines of every piece now lit replace the list while
 *  nothing on it was typed (blank rows, or lines an earlier tap listed that have no quantity yet) — so lighting
 *  BLOUSE after LEHENGA lists both, and taking it off again drops its lines. A typed row is never touched. */
export function rowsAfterPick(components: CostingComponent[], comp: string, rows: MaterialDraft[]): MaterialDraft[] {
  const listed = new Set(components.flatMap(c => c.subs.map(s => s.name.trim().toLowerCase())));
  const untouched = rows.every(m => !m.name.trim() || (!m.id && !m.po_item_id && !Number(m.qty) && listed.has(m.name.trim().toLowerCase())));
  return untouched ? materialHints(components, comp) : rows;
}
