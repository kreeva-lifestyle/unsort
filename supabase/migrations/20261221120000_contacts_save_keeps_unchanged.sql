-- Contacts — saving a contact never changes a value the person did not change.
--
-- WHY (owner, 21 Dec 2026, with the change that carries a contact's new name and phone onto its records):
--   One row on the Contacts screen can stand for a customer record and a supplier record with the same name.
--   The form shows one name, phone and address for both (the customer's first), and save_contact wrote what
--   it got back into both records. Now that a new name or phone is copied onto every challan, order,
--   purchase order and open job of the contact, that would rewrite documents when the two records differ and
--   the person only pressed Save — and a used record whose own address differs could not be saved at all.
--   So a name, phone or address sent back exactly as the form showed it leaves each record's own value;
--   a value the person changed goes into both, as before. Same signature, same checks, same caller.

create or replace function public.save_contact(
  p_customer_id uuid, p_vendor_id uuid,
  p_as_customer boolean, p_as_supplier boolean,
  p_name text, p_phone text, p_address text, p_gstin text, p_notes text, p_active boolean
) returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_cid uuid := p_customer_id;
  v_vid uuid := p_vendor_id;
  v_name text := btrim(coalesce(p_name, ''));
  v_phone text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  v_addr text := nullif(btrim(coalesce(p_address, '')), '');
  v_keep_name boolean := false;
  v_keep_phone boolean := false;
  v_keep_addr boolean := false;
begin
  if v_name = '' then raise exception 'Contact needs a name' using errcode = '23514'; end if;
  if v_phone <> '' and length(v_phone) < 10 then raise exception 'Phone needs 10 digits' using errcode = '23514'; end if;
  if not coalesce(p_as_customer, false) and not coalesce(p_as_supplier, false) then
    raise exception 'Pick at least one role — customer or supplier' using errcode = '23514';
  end if;
  if coalesce(p_as_supplier, false) and v_phone = '' then raise exception 'A supplier needs a phone' using errcode = '23514'; end if;

  -- Both records on one row: what the form showed (contactsMerge.ts — the customer's value, else the
  -- supplier's). A value sent back unchanged keeps each record's own.
  if v_cid is not null and v_vid is not null then
    select btrim(c.name) = v_name,
           regexp_replace(coalesce(nullif(c.phone, ''), v.phone, ''), '\D', '', 'g') = v_phone,
           nullif(btrim(coalesce(nullif(c.address, ''), v.address, '')), '') is not distinct from v_addr
      into v_keep_name, v_keep_phone, v_keep_addr
      from cash_challan_customers c, po_vendors v
     where c.id = v_cid and v.id = v_vid;
  end if;

  if coalesce(p_as_customer, false) then
    if v_cid is null then
      insert into cash_challan_customers (name, phone, address) values (v_name, nullif(v_phone, ''), v_addr) returning id into v_cid;
    else
      update cash_challan_customers
         set name = case when v_keep_name then name else v_name end,
             phone = case when v_keep_phone then phone else nullif(v_phone, '') end,
             address = case when v_keep_addr then address else v_addr end
       where id = v_cid;
      if not found then raise exception 'Customer not found'; end if;
    end if;
  end if;

  if coalesce(p_as_supplier, false) then
    if v_vid is null then
      insert into po_vendors (name, phone, gstin, address, notes, is_active, created_by)
      values (v_name, v_phone, nullif(btrim(coalesce(p_gstin, '')), ''), v_addr, nullif(btrim(coalesce(p_notes, '')), ''), coalesce(p_active, true), auth.uid())
      returning id into v_vid;
    else
      update po_vendors
         set name = case when v_keep_name then name else v_name end,
             phone = case when v_keep_phone then phone else v_phone end,
             gstin = nullif(btrim(coalesce(p_gstin, '')), ''),
             address = case when v_keep_addr then address else v_addr end,
             notes = nullif(btrim(coalesce(p_notes, '')), ''), is_active = coalesce(p_active, true), updated_at = now()
       where id = v_vid;
      if not found then raise exception 'Supplier not found'; end if;
    end if;
  end if;

  return jsonb_build_object('customer_id', v_cid, 'vendor_id', v_vid);
end
$$;
