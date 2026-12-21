// Contacts data: both masters in one read, one RPC to save. The list and
// the merge rules are in contactsMerge.ts (pure); this file is the only one
// that talks to Supabase.
import { supabase } from '../../lib/supabase';
import { fetchPaged } from '../../lib/fetchPaged';
import { mergeContacts, type ContactRow, type ContactForm, type CustomerSrc, type VendorSrc } from './contactsMerge';

// PostgREST answers 1000 rows per request whatever .limit() asks, so both
// masters are paged (fetchPaged) up to this ceiling — a customer past the
// first thousand must still find their supplier twin in the merge.
const MAX_ROWS = 20000;

export async function loadContacts(): Promise<ContactRow[]> {
  const [c, v] = await Promise.all([
    fetchPaged((from, to) => supabase.from('cash_challan_customers').select('id, name, phone, address').order('name').order('id').range(from, to), MAX_ROWS),
    fetchPaged((from, to) => supabase.from('po_vendors').select('id, name, phone, gstin, address, notes, is_active').order('name').order('id').range(from, to), MAX_ROWS),
  ]);
  if (c.error) throw c.error;
  if (v.error) throw v.error;
  return mergeContacts(c.data as CustomerSrc[], v.data as VendorSrc[]);
}

/** How many records use the contact (contact_uses). Once any does, only its
 *  name, phone and (for a supplier) Active switch may change — the database
 *  refuses the rest (contact_lock_used), and a new name or phone is copied
 *  onto its challans, orders, POs and open jobs (contact_carry_name). */
export type ContactUses = { challans: number; orders: number; pos: number; jobs: number };
export async function loadContactUses(c: ContactRow): Promise<ContactUses> {
  const { data, error } = await supabase.rpc('contact_uses', { p_customer_id: c.customerId, p_vendor_id: c.vendorId });
  if (error) throw error;
  return data as ContactUses;
}
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
/** "78 challans and 27 orders" — empty when nothing uses the contact. */
export function usesText(u: ContactUses | null): string {
  if (!u) return '';
  const parts = [u.challans && plural(u.challans, 'challan'), u.orders && plural(u.orders, 'order'),
    u.pos && plural(u.pos, 'purchase order'), u.jobs && plural(u.jobs, 'job')].filter(Boolean) as string[];
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0] ?? '';
}

/** save_contact (SECURITY INVOKER): one transaction across both tables. A
 *  value sent back as the form showed it keeps each record's own. */
/** delete_contact (SECURITY INVOKER): removes the customer and/or supplier
 *  record in one transaction, and refuses when any challan, pending order
 *  or PO still points at it. Jobs are checked on the screen first
 *  (ContactModal) until the database checks them too. */
export async function deleteContact(c: ContactRow): Promise<void> {
  const { error } = await supabase.rpc('delete_contact', { p_customer_id: c.customerId, p_vendor_id: c.vendorId });
  if (error) throw error;
}

export async function saveContact(existing: ContactRow | null, f: ContactForm): Promise<void> {
  const { error } = await supabase.rpc('save_contact', {
    p_customer_id: existing?.customerId ?? null, p_vendor_id: existing?.vendorId ?? null,
    p_as_customer: f.asCustomer, p_as_supplier: f.asSupplier,
    p_name: f.name, p_phone: f.phone, p_address: f.address, p_gstin: f.gstin, p_notes: f.notes, p_active: f.active,
  });
  if (error) throw error;
}
