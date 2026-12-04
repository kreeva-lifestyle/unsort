-- Purchase orders: the rate can be checked, entered or corrected while the
-- goods are received (owner's ask, 2026-12-02: "while receiving show or edit
-- rate option so a user can check or if empty user can enter rate").
--
-- Why: orders are raised before the price is known. On 2026-12-04, 9 of the 10
-- open orders had no rate on any line and 104 of 111 completed orders had a
-- line without one — the rate only shows up on the vendor's challan, and the
-- receive sheet had no place for it. Once the last receipt completes an order
-- it can no longer be revised, so the rate was lost for good.
--
-- What changes (no new column, no new function):
-- * receive_po_items: a receipt entry may carry "rate". A new rate is written
--   to the order line (amount = rate x quantity), the order's totals are
--   worked out again (po_recompute_totals), and the order's history gets a
--   revision row with the rate and total changes — exactly what a "Revise"
--   of the rate writes, so the order reads the same whichever way the rate
--   got there. The app does not ask anyone to tell the vendor about a
--   rates-only revision (poWhatsApp.vendorVisible).
--   - A line with no rate: anyone who may receive can enter it.
--   - A line that already has a rate: only an admin or manager can change it
--     (the people who may revise an order).
--   - An entry with a rate and no quantity is allowed (a line that arrived
--     earlier, priced now) as long as something is received in the same call.
-- * receive_po_challan: passes the rate through, and refuses a rate typed on
--   an order nothing is received on (it would otherwise be dropped silently).
-- Entries without "rate" behave exactly as before.

create or replace function public.receive_po_items(p_po_id uuid, p_receipts jsonb)
 returns jsonb
 language plpgsql
 set search_path to 'public'
as $function$
declare v_status text; v_num int; v_r jsonb; v_item_id uuid; v_qty numeric; v_ordered numeric; v_already numeric; v_total int; v_full int; v_n int := 0; v_sum numeric := 0;
  v_cancelled timestamptz; v_label text; v_challan text; v_challans text[] := '{}';
  v_rev int; v_old_grand numeric; v_grand numeric; v_old_rate numeric; v_rate numeric;
  v_changes jsonb := '[]'::jsonb; v_manager boolean; v_corrected boolean := false; v_reason text;
begin
  perform set_config('app.po_rpc','on',true);
  select status, po_number, revision, coalesce(grand_total, 0) into v_status, v_num, v_rev, v_old_grand from purchase_orders where id = p_po_id for update;
  if not found then raise exception 'Purchase order not found'; end if;
  if v_status not in ('approved','sent','partially_received') then
    -- Names the order (a challan books several) and reads as words, not a code.
    raise exception 'PO #% is not open for receiving (it is %)', v_num, replace(v_status, '_', ' ');
  end if;
  if p_receipts is null or jsonb_array_length(p_receipts) = 0 then raise exception 'Nothing to receive' using errcode='23514'; end if;
  for v_r in select value from jsonb_array_elements(p_receipts) loop
    v_item_id := (v_r->>'po_item_id')::uuid;
    v_qty := (v_r->>'received_qty')::numeric;
    -- The rate typed on the receive sheet, rounded to the column's scale; absent or blank = leave the rate alone.
    v_rate := round(nullif(btrim(coalesce(v_r->>'rate', '')), '')::numeric, 2);
    if (v_qty is null or v_qty <= 0) and v_rate is null then continue; end if;
    select quantity, received_qty, cancelled_at, rate, item_name || coalesce(' · ' || nullif(btrim(fabric_code), ''), '')
      into v_ordered, v_already, v_cancelled, v_old_rate, v_label from purchase_order_items where id = v_item_id and po_id = p_po_id for update;
    if not found then raise exception 'That item is not part of this purchase order'; end if;
    if v_cancelled is not null then raise exception '% was cancelled on this order — it cannot be received', v_label; end if;
    if v_rate is not null and v_rate is distinct from v_old_rate then
      if v_rate < 0 then raise exception 'Rate cannot be negative' using errcode='23514'; end if;
      if v_rate > 99999999.99 then raise exception '%: that rate is too large — check it', v_label using errcode='23514'; end if;
      if v_old_rate is not null then
        -- Changing a rate the order already carries is a revision: the same people as "Revise".
        if v_manager is null then v_manager := coalesce((select role from profiles where id = auth.uid()), '') in ('admin', 'manager'); end if;
        if not v_manager then raise exception '%: the order already has a rate — only an admin or manager can change it', v_label; end if;
        v_corrected := true;
      end if;
      update purchase_order_items set rate = v_rate, amount = round(v_rate * quantity, 2) where id = v_item_id;
      v_changes := v_changes || jsonb_build_array(jsonb_build_object('kind', 'rate', 'item_id', v_item_id, 'label', v_label, 'from', v_old_rate, 'to', v_rate));
    end if;
    if v_qty is null or v_qty <= 0 then continue; end if;
    v_challan := nullif(btrim(coalesce(v_r->>'challan_no', '')), '');
    if length(v_challan) > 40 then raise exception 'The challan number is too long (40 characters at most)'; end if;
    if v_challan is not null and not (v_challan = any (v_challans)) then v_challans := v_challans || v_challan; end if;
    -- Over-receipt is allowed (manufacturing over-delivery is normal). No <= ordered cap.
    insert into purchase_order_receipts (po_id, po_item_id, received_qty, receipt_date, remarks, received_by, challan_no)
    values (p_po_id, v_item_id, v_qty, coalesce(nullif(v_r->>'receipt_date','')::date, (now() at time zone 'Asia/Kolkata')::date), nullif(v_r->>'remarks',''), auth.uid(), v_challan);
    update purchase_order_items set received_qty = received_qty + v_qty where id = v_item_id;
    v_n := v_n + 1; v_sum := v_sum + v_qty;
  end loop;
  if v_n = 0 then raise exception 'Enter a received quantity for at least one item' using errcode='23514'; end if;
  -- A rate set while receiving changes what the order is worth: the totals follow and the order's history says so.
  if jsonb_array_length(v_changes) > 0 then
    v_grand := po_recompute_totals(p_po_id);
    if v_grand < 0 then raise exception 'Grand total cannot be negative' using errcode='23514'; end if;
    if v_old_grand <> v_grand then
      v_changes := v_changes || jsonb_build_array(jsonb_build_object('kind', 'total', 'from', v_old_grand, 'to', v_grand));
    end if;
    v_rev := v_rev + 1;
    v_reason := case when v_corrected then 'Rate changed while receiving' else 'Rate entered while receiving' end
      || case when cardinality(v_challans) > 0 then ' · challan ' || array_to_string(v_challans, ', ') else '' end;
    update purchase_orders set revision = v_rev, revised_at = now(), revised_by = auth.uid() where id = p_po_id;
    insert into purchase_order_revisions (po_id, revision, kind, changes, reason) values (p_po_id, v_rev, 'amend', v_changes, v_reason);
    perform audit_write('purchase_order', 'REVISED', p_po_id::text, 'PO #' || v_num || ' revised to Rev ' || v_rev || ' — ' || v_reason);
  end if;
  select count(*), count(*) filter (where received_qty >= quantity - 0.0001) into v_total, v_full from purchase_order_items where po_id = p_po_id;
  update purchase_orders set status = case when v_full = v_total then 'completed' else 'partially_received' end, modified_by = auth.uid(), updated_at = now() where id = p_po_id;
  perform audit_write('purchase_order', 'RECEIVE', p_po_id::text,
    'PO #' || v_num || ' — received ' || inr_text(v_sum) || ' across ' || v_n || ' item' || case when v_n = 1 then '' else 's' end
    || case when cardinality(v_challans) > 0 then ' · challan ' || array_to_string(v_challans, ', ') else '' end);
  return jsonb_build_object('ok', true, 'received_count', v_n, 'revision', v_rev);
end $function$;

create or replace function public.receive_po_challan(p_challan_no text, p_receipt_date date, p_remarks text, p_lines jsonb)
 returns jsonb
 language plpgsql
 set search_path to 'public'
as $function$
declare
  v_challan text := nullif(btrim(coalesce(p_challan_no, '')), '');
  v_po uuid; v_lines jsonb; v_vendors int; v_out jsonb := '[]'::jsonb; v_res jsonb; v_num int;
begin
  if v_challan is null then raise exception 'Enter the challan number'; end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then raise exception 'Enter a received quantity for at least one item'; end if;
  -- Every line must be a line of a PO; the POs must all be the same vendor.
  if exists (select 1 from jsonb_array_elements(p_lines) l left join purchase_order_items i on i.id = (l->>'po_item_id')::uuid where i.id is null) then
    raise exception 'That item is not part of any purchase order';
  end if;
  select count(distinct coalesce(po.vendor_id::text, 'n:' || lower(btrim(po.vendor_name)))) into v_vendors
  from jsonb_array_elements(p_lines) l join purchase_order_items i on i.id = (l->>'po_item_id')::uuid join purchase_orders po on po.id = i.po_id;
  if v_vendors > 1 then raise exception 'One challan is from one vendor — these orders are from different vendors'; end if;
  -- A rate goes with a receipt: one typed on an order nothing arrives on would be dropped below, so it is refused.
  select po.po_number into v_num
  from jsonb_array_elements(p_lines) l join purchase_order_items i on i.id = (l->>'po_item_id')::uuid join purchase_orders po on po.id = i.po_id
  group by po.id, po.po_number
  having bool_or(nullif(btrim(coalesce(l->>'rate', '')), '') is not null) and not bool_or(coalesce((l->>'received_qty')::numeric, 0) > 0)
  order by po.po_number limit 1;
  if v_num is not null then raise exception 'PO #%: a rate was typed but nothing is received on it — enter what arrived', v_num; end if;
  -- One receive per PO, in a fixed order (two people booking overlapping challans never deadlock).
  for v_po in
    select i.po_id from jsonb_array_elements(p_lines) l join purchase_order_items i on i.id = (l->>'po_item_id')::uuid
    where coalesce((l->>'received_qty')::numeric, 0) > 0 group by i.po_id order by i.po_id
  loop
    -- The order's received lines, and any line of it that only carries a rate.
    select jsonb_agg(jsonb_build_object('po_item_id', l->>'po_item_id', 'received_qty', l->'received_qty', 'receipt_date', p_receipt_date,
      'remarks', nullif(btrim(coalesce(p_remarks, '')), ''), 'challan_no', v_challan)
      || case when l ? 'rate' then jsonb_build_object('rate', l->'rate') else '{}'::jsonb end)
      into v_lines
    from jsonb_array_elements(p_lines) l join purchase_order_items i on i.id = (l->>'po_item_id')::uuid
    where i.po_id = v_po and (coalesce((l->>'received_qty')::numeric, 0) > 0 or nullif(btrim(coalesce(l->>'rate', '')), '') is not null);
    v_res := receive_po_items(v_po, v_lines);
    v_out := v_out || jsonb_build_array(jsonb_build_object('po_id', v_po, 'po_number', (select po_number from purchase_orders where id = v_po),
      'status', (select status from purchase_orders where id = v_po), 'received_count', v_res->'received_count'));
  end loop;
  if jsonb_array_length(v_out) = 0 then raise exception 'Enter a received quantity for at least one item'; end if;
  return jsonb_build_object('ok', true, 'orders', v_out);
end $function$;
