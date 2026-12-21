-- Contacts — a used supplier can still be switched to inactive.
--
-- WHY (owner, 21 Dec 2026, asked whether a used supplier should still be switchable to inactive: "Allow
-- inactive switch"): "Active" only decides whether the supplier is offered in the PO and job pickers; it is
-- not on any document. So once a contact is used, its name, phone and (for a supplier) Active can change;
-- its address, GSTIN and notes stay as they are. The refusal names what can still change.

create or replace function public.contact_lock_used()
returns trigger language plpgsql security invoker set search_path = public as $$
declare v_a int := 0; v_b int := 0; v_what text; v_may text;
begin
  -- Compared as save_contact stores them: blank and empty are the same. "Active" is not checked.
  if tg_table_name = 'po_vendors' then
    if nullif(btrim(coalesce(new.gstin, '')), '') is not distinct from nullif(btrim(coalesce(old.gstin, '')), '')
       and nullif(btrim(coalesce(new.address, '')), '') is not distinct from nullif(btrim(coalesce(old.address, '')), '')
       and nullif(btrim(coalesce(new.notes, '')), '') is not distinct from nullif(btrim(coalesce(old.notes, '')), '') then
      return new;
    end if;
    select count(*) into v_a from purchase_orders where vendor_id = old.id;
    select count(*) into v_b from jobwork_orders where vendor_id = old.id;
    v_what := concat_ws(' and ', case when v_a > 0 then v_a || ' purchase order' || case when v_a > 1 then 's' else '' end end,
                                 case when v_b > 0 then v_b || ' job' || case when v_b > 1 then 's' else '' end end);
    v_may := 'only its name, phone and Active switch can change';
  else
    if nullif(btrim(coalesce(new.address, '')), '') is not distinct from nullif(btrim(coalesce(old.address, '')), '') then
      return new;
    end if;
    select count(*) into v_a from cash_challans where customer_id = old.id;
    select count(*) into v_b from cash_challan_orders where customer_id = old.id;
    v_what := concat_ws(' and ', case when v_a > 0 then v_a || ' challan' || case when v_a > 1 then 's' else '' end end,
                                 case when v_b > 0 then v_b || ' order' || case when v_b > 1 then 's' else '' end end);
    v_may := 'only its name and phone can change';
  end if;
  if v_a + v_b > 0 then
    raise exception using errcode = '23514', message = format('%s is used on %s — %s', old.name, v_what, v_may);
  end if;
  return new;
end $$;
