// Raise POs lines (owner, 8 Dec 2026: "if both the cloth is same why can't we
// combine it to one, and at the PO select both the component"). The purchase
// plan has one line per component × sub-material, but a supplier is not
// billed that way: the same thing from the same supplier — same name,
// material code, unit and rate — is ONE PO line here, for every component it
// is used in. SUPER MUL for TOP and for PANT becomes "SUPER MUL (TOP, PANT)"
// with the two quantities added, and the PO form opens with both parts lit
// under "Fabric is for". A different rate, unit or code keeps lines apart,
// because a PO line has one of each. The printed purchase plan still lists
// every component on its own row. Pure.
import { mergeComponents } from '../../../lib/componentNames';
import type { CostingComponent, PlanLine } from './costingModel';

export interface RaiseLine {
  /** Names the plan lines folded in, so a typed buffer stays with the line while those stay together. */
  key: string;
  supplier: string; sub: string; materialCode: string; unit: string; rate: number;
  /** Every component this line buys for, in sheet order: "TOP, PANT". */
  component: string;
  /** The plan lines folded into this one, in sheet order. */
  parts: PlanLine[];
  /** What the plan asks for, before any buffer. */
  planQty: number;
}

const norm = (s: string) => s.trim().toUpperCase().replace(/\s+/g, ' ');

export function raiseLines(plan: PlanLine[]): RaiseLine[] {
  const groups = new Map<string, PlanLine[]>();
  for (const l of plan) {
    // The supplier is compared as the plan spells it, because the dialog makes one block (one PO) per spelling.
    // An item with no name is never folded into another one.
    const same = norm(l.sub) ? JSON.stringify([l.supplier, norm(l.sub), norm(l.materialCode), l.unit, l.rate]) : `line ${l.ci}.${l.si}`;
    groups.set(same, [...(groups.get(same) ?? []), l]);
  }
  return [...groups.values()].map(parts => {
    const { supplier, sub, materialCode, unit, rate } = parts[0];
    return {
      key: parts.map(p => `${p.ci}.${p.si}`).join('+'), supplier, sub, materialCode, unit, rate, parts,
      component: mergeComponents([], parts.map(p => p.component)).join(', '),
      planQty: Math.round(parts.reduce((t, p) => t + p.totalQty, 0) * 100) / 100,
    };
  });
}

/** "Change vendor" on a line: the pick for every component of it that lists the vendor chosen on the first one (`k` is
 *  that vendor's place there). A component that does not list that vendor is left out — it stays with the old vendor
 *  and shows as its own line again. */
export function vendorPicks(line: RaiseLine, components: CostingComponent[], k: number): Array<{ ci: number; si: number; k: number }> {
  const listOf = (p: PlanLine) => components[p.ci]?.subs[p.si]?.suppliers ?? [];
  const name = norm(listOf(line.parts[0])[k]?.name ?? '');
  if (!name) return [];
  return line.parts.flatMap((p, n) => {
    const at = n === 0 ? k : listOf(p).findIndex(s => norm(s.name) === name);
    return at >= 0 ? [{ ci: p.ci, si: p.si, k: at }] : [];
  });
}
