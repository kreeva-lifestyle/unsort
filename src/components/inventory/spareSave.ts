// Saving a new spare part — moved here unchanged with the Add form (AddSparePart, 23 Dec 2026). The same part
// (category + component + SKU + size) can be saved once; out-of-stock rows stay in the database but hidden from
// the list (history and revert need them), so a hidden qty-0 row is restocked instead of being an "already
// exists" trap. Every change writes its history line; a history line that fails is said, not hidden.
import { supabase } from '../../lib/supabase';
import { friendlyError } from '../../lib/friendlyError';

export interface NewSpare { product_id: string; product_name: string; component_id: string; component_name: string; sku: string; size: string; location: string; manufacturer: string; quantity: number; notes: string | null }
/** `warn`: the part is saved but its history line is not. */
export type SpareSaved = { error: string } | { restocked: boolean; warn: string };

export async function saveNewSpare(r: NewSpare): Promise<SpareSaved> {
  const { data: { user } } = await supabase.auth.getUser();
  const { data, error } = await supabase.from('inventory_extras').insert({ ...r, created_by: user?.id }).select('id').maybeSingle();
  if (data) {
    const { error: h } = await supabase.from('inventory_extras_history').insert({ extra_id: data.id, action: 'created', quantity_change: r.quantity, quantity_after: r.quantity, user_id: user?.id });
    return { restocked: false, warn: h ? 'Added, but the history log failed — ' + friendlyError(h) : '' };
  }
  if (error?.code !== '23505') return { error: error ? friendlyError(error) : 'Save failed' };
  const { data: existing } = await supabase.from('inventory_extras').select('id, quantity')
    .eq('product_id', r.product_id).eq('component_id', r.component_id).eq('sku', r.sku).eq('size', r.size).maybeSingle();
  if (!existing || existing.quantity !== 0) return { error: 'This exact part (category+component+SKU+size) already exists — use its Add button to increase quantity' };
  const { data: upd, error: upErr } = await supabase.from('inventory_extras')
    .update({ quantity: r.quantity, location: r.location, manufacturer: r.manufacturer, notes: r.notes, updated_at: new Date().toISOString() })
    .eq('id', existing.id).eq('quantity', 0).select('id').maybeSingle();
  if (upErr || !upd) return { error: upErr ? friendlyError(upErr) : 'Restock failed — try again' };
  const { error: h } = await supabase.from('inventory_extras_history').insert({ extra_id: existing.id, action: 'added', quantity_change: r.quantity, quantity_after: r.quantity, reason: 'Restocked', user_id: user?.id });
  return { restocked: true, warn: h ? 'Restocked, but the history log failed — ' + friendlyError(h) : '' };
}
