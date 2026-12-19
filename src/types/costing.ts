// Costing types kept out of database.ts (grandfathered above the size limit).
// Re-exported from database.ts — import from either.

// --- costing_stitch_rate_history (10 cols) ---
// One row each time a component's stitch rate on a costing sheet changes
// (owner, 19 Dec 2026). Written only by the database trigger
// costing_stitch_rate_log when a sheet is saved, so there is no Insert type:
// the app never writes a row. Staff read it (RLS "Staff can read").
export interface CostingStitchRateHistory {
  id: string;
  costing_product_id: string;
  /** The sheet's SKU when the change was saved. */
  sku: string;
  /** The component's name as typed on the sheet. */
  component: string;
  /** null = the rate was set for the first time. */
  old_rate: number | null;
  /** null = the rate was cleared. */
  new_rate: number | null;
  /** The rate the sheet had when the history began (19 Dec 2026), not a change. */
  is_start: boolean;
  changed_by: string | null;
  changed_by_name: string | null;
  created_at: string;
}
