-- Jobwork — the database itself stops fabric going to two jobs, and two
-- Bulk pays of the same jobs at the same moment.
--
-- WHY (owner, 16 Dec 2026: "do the database fixes for fabric given twice and
-- bulk pay"). The 16 Dec module check fixed both on the screens; these make
-- the database refuse them too, whatever screen or timing:
--   1. save_jobwork_order: a material row tied to a PO line (picked from the
--      embroidery "Fabric POs" table, or a job started from a PO) can no
--      longer take more than is left on that line: what arrived minus what
--      other jobs hold. "Hold" = jw_po_item_listed: for an open job what it
--      lists (or more, if more went out); for a closed job only what is
--      still with the jobworker (sent minus returned); cancelled jobs count
--      nothing. Each save first takes a lock on the PO line, so two people
--      saving the same TP or line at the same moment run one after the
--      other and the second is refused ("TP 2 … is already on JW #…").
--      Rows already on a job are not re-checked when the job is edited.
--   2. pay_jobwork_jobs: Bulk pay now saves through this function. It locks
--      each job, re-reads its balance and refuses if any balance changed
--      since the sheet was opened (the screen then reloads the amounts), so
--      two people paying the same jobworker together cannot both pay.
--   3. jw_sku_fabric_tps: a job that took a whole line now counts what it
--      holds by the same rule as 1, so the table and the save agree.
--
-- All SECURITY INVOKER (RLS applies). No table changes. No data changed.

create or replace function public.jw_po_item_listed(p_po_item_id uuid)
returns numeric language sql stable security invoker set search_path = public as $$
  select coalesce(sum(case when o.status = 'open' then greatest(coalesce(m.qty, 0), h.held) else greatest(h.held, 0) end), 0)
    from jobwork_materials m join jobwork_orders o on o.id = m.order_id
    cross join lateral (
      select coalesce(sum(case when e.kind = 'out' then l.qty else -l.qty end), 0) as held
        from jobwork_entry_lines l join jobwork_entries e on e.id = l.entry_id where l.material_id = m.id
    ) h
   where m.po_item_id = p_po_item_id and not m.removed and o.status <> 'cancelled'
$$;
revoke all on function public.jw_po_item_listed(uuid) from public, anon;
grant execute on function public.jw_po_item_listed(uuid) to authenticated;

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
  -- What arrived on that PO line, and what jobs already hold of it (jw_po_item_listed).
  v_recv numeric; v_listed numeric; v_po_no int; v_label text;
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
      if v_link_item is not null then
        -- Two people saving fabric of the same PO line wait for each other, so each check below sees the other's rows.
        perform pg_advisory_xact_lock(hashtextextended('jw_po_item:' || v_link_item::text, 0));
        select i.received_qty, o.po_number, i.item_name || coalesce(' · ' || nullif(btrim(i.fabric_code), ''), '')
          into v_recv, v_po_no, v_label
          from purchase_order_items i join purchase_orders o on o.id = i.po_id where i.id = v_link_item;
        if not found then raise exception '% is not on a purchase order', btrim(v_m->>'name'); end if;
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
      -- Fabric of a PO line can never be listed on jobs beyond what arrived on it (whole line or TP alike).
      if v_link_item is not null and coalesce(v_q, 0) > 0 then
        v_listed := public.jw_po_item_listed(v_link_item);
        if v_listed + v_q > coalesce(v_recv, 0) + 0.0005 then
          raise exception 'Only % of % is left from PO #% — the rest is already on other jobs',
            trim_scale(greatest(round(coalesce(v_recv, 0) - v_listed, 3), 0)), v_label, v_po_no using errcode = '23514';
        end if;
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

-- Bulk pay: p_jobs = [{id, due}] as the sheet showed them; p_pay = {pay_date, mode, reference, note}.
create or replace function public.pay_jobwork_jobs(p_jobs jsonb, p_pay jsonb)
returns int language plpgsql security invoker set search_path = public as $$
declare v_id uuid; v_due numeric; v_n int := 0; v_j jsonb;
begin
  if coalesce(public.jw_role(), '') not in ('admin', 'manager') then
    raise exception 'Only an admin or manager can record payments';
  end if;
  if p_jobs is null or jsonb_typeof(p_jobs) <> 'array' or jsonb_array_length(p_jobs) = 0 then
    raise exception 'Pick at least one job';
  end if;
  -- One lock per job, always taken in the same order, so two Bulk pays wait for each other instead of both paying.
  for v_id in select distinct (value->>'id')::uuid from jsonb_array_elements(p_jobs) order by 1 loop
    perform pg_advisory_xact_lock(hashtextextended('jw_pay:' || v_id::text, 0));
  end loop;
  for v_j in select value from jsonb_array_elements(p_jobs) loop
    v_id := (v_j->>'id')::uuid;
    select round(due, 2) into v_due from jobwork_order_summary where id = v_id;
    if not found then raise exception 'Job not found'; end if;
    if v_due is distinct from round((v_j->>'due')::numeric, 2) or v_due <= 0 then
      raise exception 'A balance changed since this sheet was opened — check the amounts and pay again' using errcode = '40001';
    end if;
    insert into jobwork_payments (order_id, amount, pay_date, mode, reference, note)
    values (v_id, v_due, coalesce(nullif(p_pay->>'pay_date', '')::date, jw_today()), coalesce(nullif(p_pay->>'mode', ''), 'cash'),
      nullif(btrim(p_pay->>'reference'), ''), nullif(btrim(p_pay->>'note'), ''));
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;
revoke all on function public.pay_jobwork_jobs(jsonb, jsonb) from public, anon;
grant execute on function public.pay_jobwork_jobs(jsonb, jsonb) to authenticated;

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
  select m.po_item_id, null, null, 0, h.hold, o.jw_number
    from jobwork_materials m join jobwork_orders o on o.id = m.order_id join lines l on l.id = m.po_item_id
    cross join lateral (
      select case when o.status = 'open' then greatest(coalesce(m.qty, 0), x.held) else greatest(x.held, 0) end as hold
        from (select coalesce(sum(case when e.kind = 'out' then jl.qty else -jl.qty end), 0) as held
                from jobwork_entry_lines jl join jobwork_entries e on e.id = jl.entry_id where jl.material_id = m.id) x
    ) h
   where m.po_receipt_id is null and not m.removed and o.status <> 'cancelled' and (o.status = 'open' or h.hold > 0)
  order by 1, 3, 2, 4
$$;
