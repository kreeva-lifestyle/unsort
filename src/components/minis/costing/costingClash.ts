// One supplier, one fabric, one code — two prices on the same sheet (owner,
// 27 Dec 2026: "If supplier name and fabric and fabric code all are same then
// at least show warning that user is entering different price for both the
// components"). A warning, never a block: the editor shows it under every line
// it touches and under the rate box of the line being edited. Matching follows
// the PO form's costing card: the same supplier as Contacts spells it or close
// to it, the same fabric name (Lining, Inner and Micro count as one) and the
// same code. Lines with no code are left out (a code is what makes it the same
// cloth), and so is Jobwork (stitching a lehenga and a blouse rightly costs
// different). Every supplier on a line counts, not only the ticked one. Pure.
import { num, money, type CostingComponent } from './costingModel';
import { fabricKey } from '../../purchaseorders/fabricSynonyms';
import { sameSupplier } from '../../purchaseorders/costingSuggest';

/** `${component index}.${line index}` → "Sample Mills F25 is ₹56 on BLOUSE" (several joined with "; "). */
export type RateClashes = Map<string, string>;

export function rateClashes(components: CostingComponent[]): RateClashes {
  type Entry = { at: string; part: string; supplier: string; code: string; cloth: string; rate: number };
  const all: Entry[] = [];
  components.forEach((c, ci) => c.subs.forEach((s, si) => {
    if (s.kind === 'jobwork' || !s.name.trim()) return;
    for (const x of s.suppliers) {
      const code = x.materialCode.trim().toUpperCase(), rate = num(x.rate);
      if (x.name.trim() && code && rate > 0) all.push({ at: `${ci}.${si}`, part: c.name.trim() || `component ${ci + 1}`, supplier: x.name.trim(), code, cloth: fabricKey(s.name), rate });
    }
  }));
  const out: RateClashes = new Map();
  for (const a of all) {
    const others = all.filter(b => b.at !== a.at && b.code === a.code && b.cloth === a.cloth && b.rate !== a.rate && sameSupplier(b.supplier, a.supplier));
    if (!others.length) continue;
    const say = `${a.supplier} ${a.code} is ${[...new Set(others.map(b => `${money(b.rate)} on ${b.part}`))].join(', ')}`;
    out.set(a.at, out.has(a.at) ? `${out.get(a.at)}; ${say}` : say);
  }
  return out;
}
