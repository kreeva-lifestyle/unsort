-- Purchase Orders → Jobwork: TPs (the lots / thans a fabric arrives in).
--
-- WHY (owner, 16 Dec 2026): "lets give option to record TP's if user wish to
-- enter in while receiving PO incase the PO is made for fabric. A proper UI
-- to display TP's. If user has entered TP's while receiving a PO lets wire it
-- smartly only with jobwork > embroidery > material given > add tp's" and "I
-- think material and TP should be combined into one. If user has entered
-- full material in PO while receiving than show full at one. And if TP's
-- are added split accordingly in jobwork". Approved on 16 Dec ("yes build the
-- TP recording").
--
-- WHAT
--   1. purchase_order_receipts.tps: the TPs of one receipt, in order
--      ({40, 38.5, 40}); null when the quantity was entered as one lot. They
--      live on the receipt, so removing a receipt takes its TPs with it.
--   2. receive_po_items also reads "tps" on a receipt line: every TP above 0
--      (3 decimals at most), at most 200, and they must add up to the
--      quantity received. Without "tps" it works as before. (Receive a
--      challan — several orders at once — does not pass TPs yet: changing
--      receive_po_challan needs the owner at the database prompt.)
--   3. jobwork_materials.po_receipt_id + po_tp_no: a material row that is one
--      TP of a PO receipt. save_jobwork_order now also takes po_item_id,
--      po_receipt_id and po_tp_no on a NEW material row (a row already on the
--      job keeps its link) and refuses a TP that another open job already
--      lists ("TP 2 of flute · chiku is already on JW #78"). The link is a
--      plain id, not a foreign key: the receipt can still be removed on the
--      PO, and the job keeps its row.
--   4. jw_sku_fabric_tps(sku): for the job form's "Fabric POs" table, every
--      TP of the design's fabric PO lines and the job that took it, and the
--      jobs that took a whole line (tp_no 0).
-- Read-only look-up: SECURITY INVOKER, signed-in users only.

alter table public.purchase_order_receipts add column if not exists tps numeric[];
alter table public.purchase_order_receipts
  add constraint purchase_order_receipts_tps_shape check (tps is null or (cardinality(tps) between 1 and 200 and 0 < all (tps)));
comment on column public.purchase_order_receipts.tps is 'The TPs (lots) this receipt arrived in, in order; null = one lot. Their sum is received_qty (checked by receive_po_items).';

alter table public.jobwork_materials add column if not exists po_receipt_id uuid;
alter table public.jobwork_materials add column if not exists po_tp_no int;
alter table public.jobwork_materials
  add constraint jobwork_materials_tp_link check ((po_receipt_id is null) = (po_tp_no is null) and (po_tp_no is null or po_tp_no >= 1));
create index if not exists jobwork_materials_po_receipt_idx on public.jobwork_materials (po_receipt_id, po_tp_no) where po_receipt_id is not null;

-- receive_po_items as it was, plus the TPs (v_tps).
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


-- save_jobwork_order as in 20261216090000, plus the PO / TP link on a new material row (v_link_*).
CREATE OR REPLACE FUNCTION public.save_jobwork_order(p_id uuid, p_order jsonb, p_materials jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  v_id uuid := p_id; v_m jsonb; v_keep uuid[] := '{}'; v_mid uuid; v_i int := 0;
  v_pieces numeric := (p_order->>'pieces')::numeric; v_done numeric; v_name text;
  v_unit text := coalesce(nullif(p_order->>'qty_unit', ''), 'pcs');
  v_old jobwork_orders%rowtype; v_new jobwork_orders%rowtype; v_r record;
  v_diff text[] := '{}'; v_gone text[]; v_qty_label text;
  v_q numeric; v_pp numeric; v_old_app boolean;
  -- Sub-components: sent or not (an older screen does not send them, and then they stay as they are).
  v_has_subs boolean := p_order ? 'subcomponents';
  v_subs jsonb := public.jw_clean_subcomponents(p_order->'subcomponents');
  -- A new material row can be one fabric line of a PO, or one TP of a PO receipt (picked from "Fabric POs").
  v_link_item uuid; v_link_receipt uuid; v_link_tp int; v_tps numeric[]; v_jw int;
begin
  if coalesce(public.jw_role(), '') not in ('admin', 'manager', 'operator') then
    raise exception 'You do not have permission to change jobwork';
  end if;
  if v_unit not in ('pcs', 'm') then raise exception 'Unit must be pieces or meters'; end if;
  if v_pieces is null or v_pieces <= 0 then
    raise exception '% must be above 0', case when v_unit = 'm' then 'Meters' else 'Pieces' end;
  end if;
  if v_unit = 'pcs' and v_pieces <> trunc(v_pieces) then raise exception 'Pieces must be a whole number'; end if;
  if v_pieces <> round(v_pieces, 2) then raise exception 'Use at most 2 decimals'; end if;
  if nullif(btrim(p_order->>'vendor_name'), '') is null then raise exception 'Pick the jobworker'; end if;
  if nullif(btrim(p_order->>'sku'), '') is null then raise exception 'Enter the SKU'; end if;
  if nullif(btrim(p_order->>'job_type'), '') is null then raise exception 'Pick the type of job'; end if;

  if v_id is null then
    insert into jobwork_orders (vendor_id, vendor_name, vendor_phone, job_type, sku, component, costing_product_id,
      pieces, qty_unit, rate, job_date, expected_date, notes, subcomponents)
    values ((p_order->>'vendor_id')::uuid, btrim(p_order->>'vendor_name'), nullif(btrim(p_order->>'vendor_phone'), ''),
      btrim(p_order->>'job_type'), upper(btrim(p_order->>'sku')), nullif(btrim(p_order->>'component'), ''),
      (p_order->>'costing_product_id')::uuid, v_pieces, v_unit, coalesce((p_order->>'rate')::numeric, 0),
      coalesce((p_order->>'job_date')::date, jw_today()), (p_order->>'expected_date')::date, nullif(btrim(p_order->>'notes'), ''),
      v_subs)
    returning id into v_id;
  else
    -- The job as it was, for the audit row's "what changed".
    select * into v_old from jobwork_orders where id = v_id for update;
    if not found then raise exception 'Job not found'; end if;
    select coalesce(sum(pcs_ok + pcs_rejected - pcs_rework), 0) into v_done from jobwork_entries where order_id = v_id;
    if v_pieces < v_done then raise exception 'The quantity cannot be below the % already received', trim_scale(v_done); end if;
    if v_unit = 'pcs' and exists (select 1 from jobwork_entries where order_id = v_id
        and (pcs_ok <> trunc(pcs_ok) or pcs_rejected <> trunc(pcs_rejected) or pcs_rework <> trunc(pcs_rework))) then
      raise exception 'This job already has part quantities — it must stay in meters';
    end if;
    update jobwork_orders set vendor_id = (p_order->>'vendor_id')::uuid, vendor_name = btrim(p_order->>'vendor_name'),
      vendor_phone = nullif(btrim(p_order->>'vendor_phone'), ''), job_type = btrim(p_order->>'job_type'),
      sku = upper(btrim(p_order->>'sku')), component = nullif(btrim(p_order->>'component'), ''),
      costing_product_id = (p_order->>'costing_product_id')::uuid, pieces = v_pieces, qty_unit = v_unit,
      rate = coalesce((p_order->>'rate')::numeric, 0), job_date = coalesce((p_order->>'job_date')::date, job_date),
      expected_date = (p_order->>'expected_date')::date, notes = nullif(btrim(p_order->>'notes'), ''),
      subcomponents = case when v_has_subs then v_subs else subcomponents end
    where id = v_id;
  end if;

  -- Materials: what changed is collected as each one is kept, changed or added.
  for v_m in select * from jsonb_array_elements(coalesce(p_materials, '[]'::jsonb)) loop
    v_i := v_i + 1;
    if nullif(btrim(v_m->>'name'), '') is null or nullif(btrim(v_m->>'unit'), '') is null then
      raise exception 'Every material needs a name and a unit';
    end if;
    -- The quantity given on this row, and the usage per piece a costing sheet may have supplied (see the header).
    v_old_app := not (v_m ? 'qty') and not (v_m ? 'send_qty');
    if v_m ? 'qty' then v_q := nullif(v_m->>'qty', '')::numeric; v_pp := (v_m->>'per_piece')::numeric;
    elsif v_m ? 'send_qty' then v_q := nullif(v_m->>'send_qty', '')::numeric; v_pp := (v_m->>'per_piece')::numeric;
    else v_q := (v_m->>'per_piece')::numeric; v_pp := null; end if;
    if v_q < 0 or v_pp < 0 then raise exception 'Quantities cannot be negative'; end if;
    v_q := nullif(trim_scale(round(v_q, 3)), 0);
    v_mid := nullif(v_m->>'id', '')::uuid;
    if v_mid is null then
      v_link_item := nullif(v_m->>'po_item_id', '')::uuid; v_link_receipt := nullif(v_m->>'po_receipt_id', '')::uuid; v_link_tp := nullif(v_m->>'po_tp_no', '')::int;
      if v_link_item is not null and not exists (select 1 from purchase_order_items where id = v_link_item) then
        raise exception '% is not on a purchase order', btrim(v_m->>'name');
      end if;
      if v_link_receipt is not null or v_link_tp is not null then
        select tps into v_tps from purchase_order_receipts where id = v_link_receipt and po_item_id = v_link_item;
        if not found or v_link_tp is null or v_link_tp < 1 or v_link_tp > coalesce(cardinality(v_tps), 0) then
          raise exception 'That TP of % is not on the purchase order receipt', btrim(v_m->>'name');
        end if;
        select o.jw_number into v_jw from jobwork_materials x join jobwork_orders o on o.id = x.order_id
         where x.po_receipt_id = v_link_receipt and x.po_tp_no = v_link_tp and not x.removed and o.status <> 'cancelled' and o.id <> v_id limit 1;
        if v_jw is not null then raise exception 'TP % of % is already on JW #%', v_link_tp, btrim(v_m->>'name'), v_jw; end if;
      end if;
      insert into jobwork_materials (order_id, name, unit, per_piece, qty, sort_order, po_item_id, po_receipt_id, po_tp_no)
      values (v_id, btrim(v_m->>'name'), btrim(v_m->>'unit'), v_pp, v_q, v_i, v_link_item, v_link_receipt, v_link_tp) returning id into v_mid;
      if p_id is not null then
        v_diff := v_diff || ('+ ' || btrim(v_m->>'name') || coalesce(' ' || trim_scale(v_q)::text || ' ' || btrim(v_m->>'unit'), ''));
      end if;
    else
      select name, unit, per_piece, qty, removed into v_r from jobwork_materials where id = v_mid and order_id = v_id;
      if not found then raise exception 'Material not found on this job'; end if;
      -- An app from before this change shows the usage (or nothing) in its box: a blank, or the usage it loaded
      -- sent back untouched, is not a wish to change the row.
      if v_old_app and (v_q is null or v_q is not distinct from v_r.per_piece) then v_q := v_r.qty; v_pp := v_r.per_piece; end if;
      if v_r.removed then
        v_diff := v_diff || ('+ ' || btrim(v_m->>'name'));
      else
        v_diff := v_diff || array_remove(array[
          jw_change(btrim(v_m->>'name'), coalesce(trim_scale(v_r.qty)::text, '—') || ' ' || v_r.unit, coalesce(trim_scale(v_q)::text, '—') || ' ' || btrim(v_m->>'unit')),
          case when v_r.per_piece is distinct from v_pp then
            jw_change(btrim(v_m->>'name') || ' usage', trim_scale(coalesce(v_r.per_piece, 0))::text || ' ' || v_r.unit, trim_scale(coalesce(v_pp, 0))::text || ' ' || btrim(v_m->>'unit')) end,
          case when v_r.name <> btrim(v_m->>'name') then 'Material ' || v_r.name || ' → ' || btrim(v_m->>'name') end
        ], null);
      end if;
      update jobwork_materials set name = btrim(v_m->>'name'), unit = btrim(v_m->>'unit'),
        per_piece = v_pp, qty = v_q, sort_order = v_i, removed = false, updated_at = now()
      where id = v_mid and order_id = v_id;
    end if;
    v_keep := v_keep || v_mid;
  end loop;

  select m.name into v_name from jobwork_materials m
  where m.order_id = v_id and not m.removed and not (m.id = any (v_keep))
    and exists (select 1 from jobwork_entry_lines l where l.material_id = m.id) limit 1;
  if v_name is not null then raise exception '% already has movements — it cannot be removed', v_name; end if;
  select coalesce(array_agg('− ' || name order by sort_order), '{}') into v_gone from jobwork_materials
  where order_id = v_id and not removed and not (id = any (v_keep));
  v_diff := v_diff || v_gone;
  update jobwork_materials set removed = true, updated_at = now()
  where order_id = v_id and not removed and not (id = any (v_keep));

  if p_id is null then
    perform audit_write('jobwork', 'CREATE', v_id::text,
      'JW #' || (select jw_number from jobwork_orders where id = v_id) || ' — ' || upper(btrim(p_order->>'sku')) || ' · ' || btrim(p_order->>'vendor_name'));
    return v_id;
  end if;

  select * into v_new from jobwork_orders where id = v_id;
  v_qty_label := case when v_new.qty_unit = 'm' then 'Meters' else 'Pieces' end;
  v_diff := array_remove(array[
    jw_change('Jobworker', v_old.vendor_name, v_new.vendor_name),
    jw_change('Phone', v_old.vendor_phone, v_new.vendor_phone),
    jw_change('Type', v_old.job_type, v_new.job_type),
    jw_change('SKU', v_old.sku, v_new.sku),
    jw_change('Component', v_old.component, v_new.component),
    case when v_old.qty_unit <> v_new.qty_unit then 'Unit ' || v_old.qty_unit || ' → ' || v_new.qty_unit end,
    jw_change(v_qty_label, trim_scale(v_old.pieces)::text, trim_scale(v_new.pieces)::text),
    jw_change('Rate', '₹' || inr_text(v_old.rate), '₹' || inr_text(v_new.rate)),
    jw_change('Job date', to_char(v_old.job_date, 'DD Mon'), to_char(v_new.job_date, 'DD Mon')),
    jw_change('Expected back', to_char(v_old.expected_date, 'DD Mon'), to_char(v_new.expected_date, 'DD Mon')),
    case when v_old.notes is distinct from v_new.notes then 'Notes changed' end,
    case when v_old.subcomponents is distinct from v_new.subcomponents then 'Sub-components changed' end
  ], null) || v_diff;

  -- A save that changed nothing was not an edit.
  if cardinality(v_diff) > 0 then
    perform audit_write('jobwork', 'UPDATE', v_id::text, 'JW #' || v_new.jw_number || ' — ' || array_to_string(v_diff, ' · '), to_jsonb(v_diff));
  end if;
  return v_id;
end $function$;

-- Every TP of the design's fabric PO lines, with the open job that lists it; tp_no 0 = a job that took the whole line.
create or replace function public.jw_sku_fabric_tps(p_sku text)
returns table (po_item_id uuid, receipt_id uuid, receipt_date date, tp_no int, qty numeric, jw_number int)
language sql stable security invoker set search_path = public as $$
  with lines as (
    select i.id from purchase_order_items i join purchase_orders o on o.id = i.po_id
     where regexp_replace(upper(coalesce(i.sku, '')), '[^A-Z0-9]', '', 'g') = regexp_replace(upper(coalesce(p_sku, '')), '[^A-Z0-9]', '', 'g')
       and regexp_replace(upper(coalesce(p_sku, '')), '[^A-Z0-9]', '', 'g') <> ''
       and o.po_type = 'fabric' and o.status not in ('cancelled', 'draft')
  )
  select r.po_item_id, r.id, r.receipt_date, t.n::int, t.q,
         (select o.jw_number from jobwork_materials m join jobwork_orders o on o.id = m.order_id
           where m.po_receipt_id = r.id and m.po_tp_no = t.n and not m.removed and o.status <> 'cancelled' limit 1)
    from purchase_order_receipts r join lines l on l.id = r.po_item_id
    cross join lateral unnest(r.tps) with ordinality t(q, n)
   where r.tps is not null
  union all
  select m.po_item_id, null, null, 0, m.qty, o.jw_number
    from jobwork_materials m join jobwork_orders o on o.id = m.order_id join lines l on l.id = m.po_item_id
   where m.po_receipt_id is null and not m.removed and o.status <> 'cancelled'
  order by 1, 3, 2, 4
$$;
revoke all on function public.jw_sku_fabric_tps(text) from public, anon;
grant execute on function public.jw_sku_fabric_tps(text) to authenticated;
