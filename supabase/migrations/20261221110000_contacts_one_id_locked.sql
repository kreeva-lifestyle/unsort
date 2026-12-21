-- Contacts — one ID everywhere, and once a contact is used only its name and phone change.
--
-- WHY (owner, 21 Dec 2026): "Once contact is used in JW/PO/CASH CHALLAN they are only allowed to change the
-- name or phone number. Nothing else. So practically in backend we need to create unique ID for every contact."
--   1. A contact already has an ID in its master: po_vendors (suppliers and jobworkers) and
--      cash_challan_customers (customers). Purchase orders, jobs, challans and challan orders point at it,
--      and from now on every new one does: a row saved without the ID takes the one contact with exactly
--      that name; a challan or challan order with a new name adds the customer to Contacts (as Cash Challan
--      already does); a purchase order or job naming someone not in Contacts is refused (a supplier needs a
--      phone, so it is added in Contacts first). Rows whose contact does not change are left as they are —
--      13 old purchase orders name 5 suppliers who are not in Contacts.
--   2. Once a contact is used, its address, GSTIN, notes and "active" stay as they are (a trigger on each
--      master, whatever screen saves it); its name and phone can still change.
--   3. A new name or phone is carried onto the contact's purchase orders, challans, challan orders and open
--      jobs, so every list and statement that groups by name keeps one contact together. A phone is
--      replaced only where it was the old one. Closed jobs follow once their guard allows it — a separate
--      change that needs the owner's approval. The challan guard lets only that copied name and phone
--      through, on paid and voided challans too; every money column stays pinned.
--   4. The 4 old challan orders saved without the ID take it from their exact name.

-- ── How much a contact is used: for the Contacts screen ──
create or replace function public.contact_uses(p_customer_id uuid, p_vendor_id uuid)
returns jsonb language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
    'challans', (select count(*) from cash_challans where customer_id = p_customer_id),
    'orders',   (select count(*) from cash_challan_orders where customer_id = p_customer_id),
    'pos',      (select count(*) from purchase_orders where vendor_id = p_vendor_id),
    'jobs',     (select count(*) from jobwork_orders where vendor_id = p_vendor_id))
$$;
revoke all on function public.contact_uses(uuid, uuid) from public, anon;
grant execute on function public.contact_uses(uuid, uuid) to authenticated;

-- ── Once used, a contact keeps its address, GSTIN, notes and "active"; the name and phone may change ──
create or replace function public.contact_lock_used()
returns trigger language plpgsql security invoker set search_path = public as $$
declare v_a int := 0; v_b int := 0; v_what text;
begin
  -- Compared as save_contact stores them: blank and empty are the same.
  if tg_table_name = 'po_vendors' then
    if nullif(btrim(coalesce(new.gstin, '')), '') is not distinct from nullif(btrim(coalesce(old.gstin, '')), '')
       and nullif(btrim(coalesce(new.address, '')), '') is not distinct from nullif(btrim(coalesce(old.address, '')), '')
       and nullif(btrim(coalesce(new.notes, '')), '') is not distinct from nullif(btrim(coalesce(old.notes, '')), '')
       and new.is_active is not distinct from old.is_active then
      return new;
    end if;
    select count(*) into v_a from purchase_orders where vendor_id = old.id;
    select count(*) into v_b from jobwork_orders where vendor_id = old.id;
    v_what := concat_ws(' and ', case when v_a > 0 then v_a || ' purchase order' || case when v_a > 1 then 's' else '' end end,
                                 case when v_b > 0 then v_b || ' job' || case when v_b > 1 then 's' else '' end end);
  else
    if nullif(btrim(coalesce(new.address, '')), '') is not distinct from nullif(btrim(coalesce(old.address, '')), '') then
      return new;
    end if;
    select count(*) into v_a from cash_challans where customer_id = old.id;
    select count(*) into v_b from cash_challan_orders where customer_id = old.id;
    v_what := concat_ws(' and ', case when v_a > 0 then v_a || ' challan' || case when v_a > 1 then 's' else '' end end,
                                 case when v_b > 0 then v_b || ' order' || case when v_b > 1 then 's' else '' end end);
  end if;
  if v_a + v_b > 0 then
    raise exception using errcode = '23514', message = format('%s is used on %s — only its name and phone can change', old.name, v_what);
  end if;
  return new;
end $$;
revoke all on function public.contact_lock_used() from public, anon;
create trigger trg_po_vendors_lock_used before update on public.po_vendors
  for each row execute function public.contact_lock_used();
create trigger trg_cash_challan_customers_lock_used before update on public.cash_challan_customers
  for each row execute function public.contact_lock_used();

-- ── A contact's new name or phone goes onto its records ──
-- Runs as the database owner so a rename never stops at a record the person editing Contacts may not change
-- by hand; each guard still runs, and lets only the copied name and phone through.
create or replace function public.contact_carry_name()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_po text := current_setting('app.po_rpc', true); v_ord text := current_setting('app.order_rpc', true);
  v_ren text := current_setting('app.contact_rename', true);
begin
  if new.name is not distinct from old.name and new.phone is not distinct from old.phone then return null; end if;
  perform set_config('app.contact_rename', 'on', true);
  if tg_table_name = 'po_vendors' then
    perform set_config('app.po_rpc', 'on', true);
    update purchase_orders set vendor_name = new.name,
           vendor_phone = case when vendor_phone is not distinct from old.phone then new.phone else vendor_phone end
     where vendor_id = new.id
       and (vendor_name is distinct from new.name or (vendor_phone is not distinct from old.phone and old.phone is distinct from new.phone));
    update jobwork_orders set vendor_name = new.name,
           vendor_phone = case when vendor_phone is not distinct from old.phone then nullif(new.phone, '') else vendor_phone end
     where vendor_id = new.id and status = 'open'
       and (vendor_name is distinct from new.name or (vendor_phone is not distinct from old.phone and old.phone is distinct from new.phone));
  else
    perform set_config('app.order_rpc', 'on', true);
    update cash_challans set customer_name = new.name,
           customer_phone = case when customer_phone is not distinct from old.phone then new.phone else customer_phone end
     where customer_id = new.id
       and (customer_name is distinct from new.name or (customer_phone is not distinct from old.phone and old.phone is distinct from new.phone));
    update cash_challan_orders set customer_name = new.name,
           customer_phone = case when customer_phone is not distinct from old.phone then new.phone else customer_phone end
     where customer_id = new.id
       and (customer_name is distinct from new.name or (customer_phone is not distinct from old.phone and old.phone is distinct from new.phone));
  end if;
  perform set_config('app.po_rpc', coalesce(v_po, ''), true);
  perform set_config('app.order_rpc', coalesce(v_ord, ''), true);
  perform set_config('app.contact_rename', coalesce(v_ren, ''), true);
  return null;
end $$;
revoke all on function public.contact_carry_name() from public, anon, authenticated;
create trigger trg_po_vendors_carry_name after update of name, phone on public.po_vendors
  for each row execute function public.contact_carry_name();
create trigger trg_cash_challan_customers_carry_name after update of name, phone on public.cash_challan_customers
  for each row execute function public.contact_carry_name();

-- ── Every new purchase order, job, challan and challan order points at its contact ──
create or replace function public.contact_link()
returns trigger language plpgsql security invoker set search_path = public as $$
declare v_ids uuid[]; v_name text;
begin
  if tg_table_name in ('purchase_orders', 'jobwork_orders') then
    if tg_op = 'UPDATE' and new.vendor_id is not distinct from old.vendor_id and new.vendor_name is not distinct from old.vendor_name then
      return new;
    end if;
    if new.vendor_id is null and nullif(btrim(coalesce(new.vendor_name, '')), '') is not null then
      select array_agg(id) into v_ids from po_vendors where lower(btrim(name)) = lower(btrim(new.vendor_name));
      if coalesce(cardinality(v_ids), 0) = 1 then new.vendor_id := v_ids[1]; end if;
      if new.vendor_id is null then
        raise exception using errcode = '23514', message = format('%s is not in Contacts — add the %s in Contacts first, then pick it',
          btrim(new.vendor_name), case when tg_table_name = 'jobwork_orders' then 'jobworker' else 'supplier' end);
      end if;
    end if;
    if new.vendor_id is not null then
      select name into v_name from po_vendors where id = new.vendor_id;
      if v_name is not null then new.vendor_name := v_name; end if;
    end if;
  else
    if tg_op = 'UPDATE' and new.customer_id is not distinct from old.customer_id and new.customer_name is not distinct from old.customer_name then
      return new;
    end if;
    if new.customer_id is null and nullif(btrim(coalesce(new.customer_name, '')), '') is not null then
      select id into new.customer_id from cash_challan_customers where lower(name) = lower(btrim(new.customer_name));
      if new.customer_id is null then
        insert into cash_challan_customers (name, phone) values (btrim(new.customer_name), nullif(btrim(coalesce(new.customer_phone, '')), ''))
        returning id into new.customer_id;
      end if;
    end if;
    if new.customer_id is not null then
      select name into v_name from cash_challan_customers where id = new.customer_id;
      if v_name is not null then new.customer_name := v_name; end if;
    end if;
  end if;
  return new;
end $$;
revoke all on function public.contact_link() from public, anon;
create trigger trg_po_contact_link before insert or update of vendor_id, vendor_name on public.purchase_orders
  for each row execute function public.contact_link();
create trigger trg_jobwork_orders_contact_link before insert or update of vendor_id, vendor_name on public.jobwork_orders
  for each row execute function public.contact_link();
create trigger trg_cash_challans_contact_link before insert or update of customer_id, customer_name on public.cash_challans
  for each row execute function public.contact_link();
create trigger trg_challan_order_contact_link before insert or update of customer_id, customer_name on public.cash_challan_orders
  for each row execute function public.contact_link();

-- ── The challan guard lets a rename's copied name and phone through (the live code, md5-checked, with that added) ──
CREATE OR REPLACE FUNCTION public.protect_challan_immutability()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
begin
  -- A contact renamed in Contacts (owner, 21 Dec 2026): only the copied customer name and phone change,
  -- every other column — money, status, handover — stays exactly as it was.
  if current_setting('app.contact_rename', true) = 'on'
     and (to_jsonb(new) - 'customer_name' - 'customer_phone') = (to_jsonb(old) - 'customer_name' - 'customer_phone') then
    return new;
  end if;
  -- Handover stamping: only handover_id changed, inside the handover trigger.
  if (new.handover_id is distinct from old.handover_id)
     and current_setting('app.challan_rpc', true) = 'on'
     and row(new.id, new.challan_number, new.customer_id, new.customer_name,
             new.customer_phone, new.status, new.subtotal, new.discount_type,
             new.discount_value, new.discount_amount, new.round_off, new.total,
             new.amount_paid, new.payment_mode, new.payment_date, new.notes,
             new.tags, new.created_by, new.modified_by, new.voided_by,
             new.voided_at, new.shipping_charges, new.is_return,
             new.source_challan_id, new.inventory_deducted)
       is not distinct from
         row(old.id, old.challan_number, old.customer_id, old.customer_name,
             old.customer_phone, old.status, old.subtotal, old.discount_type,
             old.discount_value, old.discount_amount, old.round_off, old.total,
             old.amount_paid, old.payment_mode, old.payment_date, old.notes,
             old.tags, old.created_by, old.modified_by, old.voided_by,
             old.voided_at, old.shipping_charges, old.is_return,
             old.source_challan_id, old.inventory_deducted)
  then
    return new;
  end if;

  -- If only inventory_deducted changed, always allow it
  if (new.inventory_deducted is distinct from old.inventory_deducted)
     and row(new.id, new.challan_number, new.customer_id, new.customer_name,
             new.status, new.subtotal, new.discount_type, new.discount_value,
             new.discount_amount, new.round_off, new.total, new.amount_paid,
             new.payment_mode, new.payment_date, new.notes, new.tags,
             new.created_by, new.modified_by, new.voided_by, new.voided_at,
             new.shipping_charges, new.is_return, new.source_challan_id)
       is not distinct from
         row(old.id, old.challan_number, old.customer_id, old.customer_name,
             old.status, old.subtotal, old.discount_type, old.discount_value,
             old.discount_amount, old.round_off, old.total, old.amount_paid,
             old.payment_mode, old.payment_date, old.notes, old.tags,
             old.created_by, old.modified_by, old.voided_by, old.voided_at,
             old.shipping_charges, old.is_return, old.source_challan_id)
  then
    return new;
  end if;

  -- If only notes changed, allow it (non-financial metadata edit)
  if (new.notes is distinct from old.notes)
     and row(new.id, new.challan_number, new.customer_id, new.customer_name,
             new.customer_phone, new.status, new.subtotal, new.discount_type,
             new.discount_value, new.discount_amount, new.round_off, new.total,
             new.amount_paid, new.payment_mode, new.payment_date, new.tags,
             new.created_by, new.modified_by, new.voided_by, new.voided_at,
             new.shipping_charges, new.is_return, new.source_challan_id,
             new.inventory_deducted)
       is not distinct from
         row(old.id, old.challan_number, old.customer_id, old.customer_name,
             old.customer_phone, old.status, old.subtotal, old.discount_type,
             old.discount_value, old.discount_amount, old.round_off, old.total,
             old.amount_paid, old.payment_mode, old.payment_date, old.tags,
             old.created_by, old.modified_by, old.voided_by, old.voided_at,
             old.shipping_charges, old.is_return, old.source_challan_id,
             old.inventory_deducted)
  then
    return new;
  end if;

  if old.status = 'voided' then
    raise exception 'Voided challans cannot be modified — this is a permanent financial record.';
  end if;

  -- Voiding unwinds payments and return credit; only void_challan does
  -- that, so a bare status flip would lose money from the books.
  if new.status = 'voided' and current_setting('app.challan_rpc', true) is distinct from 'on' then
    raise exception 'Void a challan from the app — it has to unwind its payments';
  end if;

  if old.status = 'paid' then
    if new.status = 'voided' then
      return new;
    end if;
    if new.status = 'unpaid' and new.amount_paid = 0
       and current_setting('app.challan_rpc', true) = 'on' then
      return new;
    end if;
    if new.status = 'partial'
       and new.amount_paid > 0 and new.amount_paid < old.amount_paid
       and current_setting('app.challan_rpc', true) = 'on'
       and not old.is_return
       and new.total = old.total
       and new.subtotal = old.subtotal
       and new.discount_amount is not distinct from old.discount_amount
       and new.shipping_charges is not distinct from old.shipping_charges
       and new.round_off is not distinct from old.round_off
       and new.is_return = old.is_return
    then
      return new;
    end if;
    -- Return-credit settlement (settle_return_refund / apply_return_credit)
    -- and its undo (undo_challan_batch / void_challan): inside an RPC a
    -- return's amount_paid may RISE up to total (credit consumed) or FALL
    -- to no less than 0 (credit handed back); payment_mode / payment_date /
    -- modified_by may be stamped; every other column (incl. handover_id) is
    -- pinned; status stays 'paid'.
    if old.is_return
       and new.status = 'paid'
       and current_setting('app.challan_rpc', true) = 'on'
       and new.amount_paid is distinct from coalesce(old.amount_paid, 0)
       and new.amount_paid >= 0
       and new.amount_paid <= old.total
       and row(new.id, new.challan_number, new.customer_id, new.customer_name,
               new.customer_phone, new.status, new.subtotal, new.discount_type,
               new.discount_value, new.discount_amount, new.round_off, new.total,
               new.notes, new.tags, new.created_by, new.voided_by,
               new.voided_at, new.shipping_charges, new.is_return,
               new.source_challan_id, new.inventory_deducted, new.handover_id)
         is not distinct from
           row(old.id, old.challan_number, old.customer_id, old.customer_name,
               old.customer_phone, old.status, old.subtotal, old.discount_type,
               old.discount_value, old.discount_amount, old.round_off, old.total,
               old.notes, old.tags, old.created_by, old.voided_by,
               old.voided_at, old.shipping_charges, old.is_return,
               old.source_challan_id, old.inventory_deducted, old.handover_id)
    then
      return new;
    end if;
    raise exception 'Paid challans cannot be edited — unpay them through the app first.';
  end if;

  return new;
end;
$function$;

-- ── The 4 old challan orders saved without the ID take it from their exact name ──
select set_config('app.order_rpc', 'on', true);
update public.cash_challan_orders o set customer_id = c.id
  from public.cash_challan_customers c
 where o.customer_id is null and lower(c.name) = lower(btrim(o.customer_name));
select set_config('app.order_rpc', '', true);
