// Inventory line types (inventory_items). Re-exported from database.ts —
// import from either. A line holds `quantity` identical pieces (same design,
// size, status, parts, tags, location); split_inventory_item moves pieces off a
// line, and complete_item_with_extra / complete_inventory_pair complete one
// piece of a line of several (owner, 29 Dec 2026).

// ─── inventory_items (22 cols) ───────────────────────────────────────────

export interface InventoryItem {
  id: string;
  product_id: string;
  batch_number: string | null;
  serial_number: string | null;
  status: 'unsorted' | 'damaged' | 'complete' | 'completed' | null;
  damage_type: string | null;
  damage_description: string | null;
  damage_severity: 'minor' | 'moderate' | 'severe' | 'critical' | null;
  location: string | null;
  notes: string | null;
  reported_by: string | null;
  created_at: string | null;
  updated_at: string | null;
  order_id: string | null;
  marketplace: string | null;
  ticket_id: string | null;
  link: string | null;
  paired_with: string | null;
  size: string | null;
  status_changed_at: string | null;
  manufacturer: string;
  /** How many identical pieces the line holds (1–9,999). Owner, 29 Dec 2026. */
  quantity: number;
}

export type InventoryItemInsert = {
  id?: string;
  product_id: string;
  batch_number?: string | null;
  serial_number?: string | null;
  status?: 'unsorted' | 'damaged' | 'complete' | 'completed' | null;
  damage_type?: string | null;
  damage_description?: string | null;
  damage_severity?: 'minor' | 'moderate' | 'severe' | 'critical' | null;
  location?: string | null;
  notes?: string | null;
  reported_by?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  order_id?: string | null;
  marketplace?: string | null;
  ticket_id?: string | null;
  link?: string | null;
  paired_with?: string | null;
  size?: string | null;
  status_changed_at?: string | null;
  manufacturer: string;
  quantity?: number;
};
