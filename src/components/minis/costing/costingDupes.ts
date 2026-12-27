// One product costing per design (owner, 27 Dec 2026: "Make sure product
// costing should not have duplicate SKU. Show error that product costing is
// already added."). The editor compares the SKU being typed with every other
// saved sheet — on letters and digits only, as the rest of the app reads a
// SKU ("drs 230" = "DRS-230" = "DRS230") — and says so under the SKU box at
// once, not only when Save is pressed. The database refuses the same thing
// (costing_products_sku_letters_key), for a sheet someone else saved meanwhile.
import type { CostingProduct, SheetProblem } from './costingModel';

export const costingSkuKey = (sku: string): string => sku.toUpperCase().replace(/[^A-Z0-9]/g, '');

/** Another saved sheet with this SKU (not the one being edited), or null. */
export function costingTakenBy(sku: string, id: string, others: Pick<CostingProduct, 'id' | 'sku'>[]): Pick<CostingProduct, 'id' | 'sku'> | null {
  const k = costingSkuKey(sku);
  if (!k) return null;
  return others.find(o => o.id !== id && costingSkuKey(o.sku) === k) ?? null;
}

export const dupMessage = (sku: string): string => `Product costing for ${sku} is already added`;

/** The problem Save lists for a SKU another sheet has. */
export const dupProblem = (taken: { sku: string } | null): SheetProblem[] =>
  taken ? [{ msg: `${dupMessage(taken.sku)} — open it from the list`, target: 'cost-f-sku' }] : [];

/** The database's refusal, in the same words; `plain` makes friendlyError show it as it is. */
export const dupError = (sku: string): Error & { plain: true } => Object.assign(new Error(`${dupMessage(sku)} — open it from the list instead.`), { plain: true as const });
