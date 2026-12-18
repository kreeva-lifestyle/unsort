-- Jobwork — the fabric check names the job that holds it, and judges the job as saved.
--
-- WHY (owner, 18 Dec 2026, on JW #79: "Only 14 of Banglori · 896 is left from
-- PO #171 — the rest is already on other jobs … can you explain?" and "if the
-- rest is used in another job then show which one it is"). PO #171 brought
-- 63 m; JW #79 itself already listed 49 m. Tapping PO #171 in "Fabric POs"
-- added a second row (the free 14 m) and the owner typed more meters into it.
-- The refusal was right, but its words were wrong: no other job held any.
--
-- What changes (save_jobwork_order; nothing else in it):
--   1. The refusal names who holds the fabric and what this job can have:
--      "Only 63 m of Banglori · 896 came on PO #171, and 30 m of it is on
--      JW #80. This job can have 33 m — it lists 49 m." With no other job:
--      "Only 63 m of … came on PO #171. This job can have 63 m — it lists
--      112 m in 2 rows."
--   2. The check runs once the rows are saved, on the job as saved: a row
--      taken off with × in the same save no longer counts (taking the row off
--      and picking the fabric again was refused before).
--   3. Raising an existing row above what arrived is refused too (49 m → 80 m
--      on a 63 m line went through before). Only lines this save adds to or
--      raises are checked, so editing anything else on an older job never
--      trips it. Today no PO line is listed beyond what arrived (checked).
--   4. Every PO line the save touches is locked once, in a fixed order, before
--      any row changes (it was locked per new row, in the order sent).
--
-- jw_po_item_holders(line) = each job holding that PO line and how much, by
-- the rule jw_po_item_listed already used (open job: what it lists, or more
-- if more went out; closed job: what is still with the jobworker; cancelled:
-- nothing). jw_po_item_listed stays as it is.
-- SECURITY INVOKER (RLS applies). No table or data changes.

create or replace function public.jw_po_item_holders(p_po_item_id uuid)
returns table (holder_order uuid, holder_jw int, holder_qty numeric, holder_rows int)
language sql stable security invoker set search_path = public as $$
  select o.id, o.jw_number,
         sum(case when o.status = 'open' then greatest(coalesce(m.qty, 0), h.held) else greatest(h.held, 0) end),
         count(*)::int
    from jobwork_materials m join jobwork_orders o on o.id = m.order_id
    cross join lateral (
      select coalesce(sum(case when e.kind = 'out' then l.qty else -l.qty end), 0) as held
        from jobwork_entry_lines l join jobwork_entries e on e.id = l.entry_id where l.material_id = m.id
    ) h
   where m.po_item_id = p_po_item_id and not m.removed and o.status <> 'cancelled'
   group by o.id, o.jw_number
$$;
revoke all on function public.jw_po_item_holders(uuid) from public, anon;
grant execute on function public.jw_po_item_holders(uuid) to authenticated;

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
  -- What arrived on that PO line, and who holds it (jw_po_item_holders) — checked once the rows are saved.
  v_recv numeric; v_po_no int; v_label text; v_u text;
  v_items uuid[] := '{}'; v_item uuid; v_before jsonb := '{}';
  v_mine numeric; v_rows int; v_others_q numeric; v_others_n int; v_one int; v_others text; v_cap numeric;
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

  -- Every PO line this save can touch (the new rows' lines and the lines this job already lists) is locked
  -- in one fixed order, so two saves of the same fabric run one after the other and never wait on each
  -- other. What this job holds of each line now is noted for the check after the rows are saved.
  select coalesce(array_agg(distinct x order by x), '{}') into v_items from (
    select nullif(e->>'po_item_id', '')::uuid as x from jsonb_array_elements(coalesce(p_materials, '[]'::jsonb)) e
     where nullif(e->>'id', '') is null
    union all
    select m.po_item_id from jobwork_materials m where m.order_id = v_id and not m.removed
  ) t where x is not null;
  foreach v_item in array v_items loop
    perform pg_advisory_xact_lock(hashtextextended('jw_po_item:' || v_item::text, 0));
  end loop;
  select coalesce(jsonb_object_agg(i::text, (select coalesce(sum(h.holder_qty), 0) from public.jw_po_item_holders(i) h where h.holder_order = v_id)), '{}')
    into v_before from unnest(v_items) i;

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

  -- Fabric of a PO line can never be listed on jobs beyond what arrived on it (whole line or TP alike).
  -- Checked on the job as saved, so a row taken off in this same save no longer counts, for each line this
  -- save added to or raised (an existing row raised counts too). The refusal says how much came, which
  -- jobs hold the rest and how much this job can have (owner, 18 Dec 2026).
  foreach v_item in array v_items loop
    select coalesce(sum(h.holder_qty) filter (where h.holder_order = v_id), 0),
           coalesce(sum(h.holder_rows) filter (where h.holder_order = v_id), 0),
           coalesce(sum(h.holder_qty) filter (where h.holder_order <> v_id and h.holder_qty > 0), 0),
           count(*) filter (where h.holder_order <> v_id and h.holder_qty > 0),
           max(h.holder_jw) filter (where h.holder_order <> v_id and h.holder_qty > 0)
      into v_mine, v_rows, v_others_q, v_others_n, v_one
      from public.jw_po_item_holders(v_item) h;
    continue when v_mine <= coalesce((v_before->>v_item::text)::numeric, 0) + 0.0005;
    select coalesce(i.received_qty, 0), o.po_number, i.item_name || coalesce(' · ' || nullif(btrim(i.fabric_code), ''), ''),
           case lower(btrim(coalesce(i.unit, ''))) when 'meter' then ' m' when 'meters' then ' m' when 'mtr' then ' m'
             when 'pcs' then ' pcs' when '' then '' else ' ' || lower(btrim(i.unit)) end
      into v_recv, v_po_no, v_label, v_u
      from purchase_order_items i join purchase_orders o on o.id = i.po_id where i.id = v_item;
    continue when v_mine + v_others_q <= v_recv + 0.0005;
    if v_recv <= 0 then
      raise exception 'Nothing of % has arrived on PO #% yet — receive it on the purchase order first', v_label, v_po_no using errcode = '23514';
    end if;
    select string_agg(trim_scale(round(h.holder_qty, 3))::text || v_u || ' on JW #' || h.holder_jw, ', ' order by h.holder_jw) into v_others
      from public.jw_po_item_holders(v_item) h where h.holder_order <> v_id and h.holder_qty > 0;
    v_cap := greatest(v_recv - v_others_q, 0);
    raise exception using errcode = '23514', message = format('Only %s of %s came on PO #%s%s. %s',
      trim_scale(round(v_recv, 3))::text || v_u, v_label, v_po_no,
      case when v_others_n = 0 then ''
           when v_cap <= 0 and v_others_n = 1 then ', and all of it is on JW #' || v_one
           when v_cap <= 0 then ', and all of it is on other jobs (' || v_others || ')'
           when v_others_n = 1 then ', and ' || trim_scale(round(v_others_q, 3))::text || v_u || ' of it is on JW #' || v_one
           else ', and ' || trim_scale(round(v_others_q, 3))::text || v_u || ' of it is on other jobs (' || v_others || ')' end,
      case when v_cap <= 0 then 'This job can have none of it.'
           else 'This job can have ' || trim_scale(round(v_cap, 3))::text || v_u || ' — it lists ' || trim_scale(round(v_mine, 3))::text || v_u
                || case when v_rows > 1 then ' in ' || v_rows || ' rows' else '' end || '.' end);
  end loop;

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
