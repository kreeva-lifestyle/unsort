-- Purchase Orders — a rate is compulsory to receive.
--
-- WHY (owner, 27 Dec 2026): "Make compulsory to enter rate while receiving any
-- PO." Orders are often raised before the price is known, so a line could be
-- received with no rate and its fabric never reached the money figures (only
-- about a quarter of fabric meters carried a rate). From now on a line that
-- receives anything must carry a rate above 0 — the one on the order, or one
-- typed on the receive sheet in the same save (which is written to the order
-- and its history, as before). A line that only gets a rate, with nothing
-- received, is unchanged.
--
-- receive_po_items is the one place every receipt goes through: the Receive
-- box calls it, and receive_po_challan (one challan on several orders) calls
-- it once per order, so the challan path holds the same rule. Both screens
-- check first and say which line needs its rate; this is the backstop for an
-- old tab or another path. Nothing else in the function changes.

CREATE OR REPLACE FUNCTION public.receive_po_items(p_po_id uuid, p_receipts jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare v_status text; v_num int; v_r jsonb; v_item_id uuid; v_qty numeric; v_ordered numeric; v_already numeric; v_total int; v_full int; v_n int := 0; v_sum numeric := 0;
  v_cancelled timestamptz; v_label text; v_challan text; v_challans text[] := '{}';
  v_rev int; v_old_grand numeric; v_grand numeric; v_old_rate numeric; v_rate numeric;
  v_changes jsonb := '[]'::jsonb; v_manager boolean; v_corrected boolean := false; v_reason text;
  v_tps numeric[];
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
    -- Nothing is received without a rate on its line (owner, 27 Dec 2026): the order's, or the one typed now.
    if coalesce(v_rate, v_old_rate, 0) <= 0 then
      raise exception '%: enter its rate to receive it', left(v_label, 48) using errcode = '23514';
    end if;
    v_challan := nullif(btrim(coalesce(v_r->>'challan_no', '')), '');
    if length(v_challan) > 40 then raise exception 'The challan number is too long (40 characters at most)'; end if;
    if v_challan is not null and not (v_challan = any (v_challans)) then v_challans := v_challans || v_challan; end if;
    -- TPs: the lots the quantity came in (optional). Each above 0, at most 3 decimals and 200 of them, adding up to the quantity.
    v_tps := null;
    if jsonb_typeof(v_r->'tps') = 'array' and jsonb_array_length(v_r->'tps') > 0 then
      select array_agg(x::numeric order by o) into v_tps from jsonb_array_elements_text(v_r->'tps') with ordinality t(x, o);
      if cardinality(v_tps) > 200 then raise exception '%: at most 200 TPs on one receipt', v_label using errcode='23514'; end if;
      if exists (select 1 from unnest(v_tps) q where q is null or q <= 0) then raise exception '%: every TP needs a quantity above 0', v_label using errcode='23514'; end if;
      if exists (select 1 from unnest(v_tps) q where q <> round(q, 3)) then raise exception '%: a TP takes at most 3 decimals', v_label using errcode='23514'; end if;
      if abs((select sum(q) from unnest(v_tps) q) - v_qty) > 0.0005 then
        raise exception '%: the TPs add up to %, not the % received', v_label, trim_scale((select sum(q) from unnest(v_tps) q)), trim_scale(v_qty) using errcode='23514';
      end if;
    end if;
    -- Over-receipt is allowed (manufacturing over-delivery is normal). No <= ordered cap.
    insert into purchase_order_receipts (po_id, po_item_id, received_qty, receipt_date, remarks, received_by, challan_no, tps)
    values (p_po_id, v_item_id, v_qty, coalesce(nullif(v_r->>'receipt_date','')::date, (now() at time zone 'Asia/Kolkata')::date), nullif(v_r->>'remarks',''), auth.uid(), v_challan, v_tps);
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
