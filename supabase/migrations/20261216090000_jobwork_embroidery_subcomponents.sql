-- Jobwork — embroidery sub-components, and two look-ups that save typing.
--
-- WHY (owner, 16 Dec 2026): "For embroidery selection the fields are
-- different. If user selects Embroidery than show fields like Sub component.
-- Just like material given. Subcomponent will include text field, unit,
-- numbers only. Also load material given in smarter way if embroidery is
-- selected. show recent PO's of fabric in table form only for that SKU ...
-- Also make subcomponent smarter on next JO raise for that SKU. help user to
-- enter less. Make PDF changes accordingly."
--
-- WHAT
--   1. jobwork_orders.subcomponents: what the embroiderer works on, one row
--      each — [{"name": "Kali", "unit": "Pcs", "qty": 96}, ...]. A list kept
--      on the job (it has no movements of its own, unlike materials), so a
--      JSON array, empty for every other job.
--   2. save_jobwork_order (same arguments) also saves p_order->'subcomponents'
--      when it is sent: each row needs a name and a number above 0, unit Pcs
--      (whole number) or Meter (2 decimals), at most 40 rows. A caller that
--      does not send the key (a screen still on the build before this one)
--      leaves the list as it was. The audit row says "Sub-components
--      changed". start_jobwork_from_po saves through it, so it gets the same.
--   3. jw_sku_fabric_lines(sku): the newest fabric PO lines bought for that
--      design (ordered, received), for the job form's "Fabric POs" table.
--   4. jw_embroidery_memory(sku): the last embroidery job of that design
--      that listed sub-components (to offer them again), and the names used
--      on any job before, most used first (suggestions while typing).
-- Both look-ups are read-only, SECURITY INVOKER (the caller's own read
-- rights apply), signed-in users only. purchase_order_items is matched on
-- its existing SKU-key index; jobwork_orders on its sku index.

alter table public.jobwork_orders
  add column if not exists subcomponents jsonb not null default '[]'::jsonb;
alter table public.jobwork_orders
  add constraint jobwork_orders_subcomponents_array check (jsonb_typeof(subcomponents) = 'array');
comment on column public.jobwork_orders.subcomponents is
  'Embroidery: the parts worked on, [{name, unit (Pcs|Meter), qty}]. Empty for other jobs. Saved by save_jobwork_order.';

-- The rows as they are stored: names trimmed, numbers checked, empty rows left out.
create or replace function public.jw_clean_subcomponents(p jsonb)
returns jsonb language plpgsql immutable set search_path = public as $$
declare v_r jsonb; v_out jsonb := '[]'::jsonb; v_name text; v_unit text; v_q numeric;
begin
  if p is null or jsonb_typeof(p) <> 'array' then return '[]'::jsonb; end if;
  for v_r in select value from jsonb_array_elements(p) loop
    v_name := nullif(btrim(coalesce(v_r->>'name', '')), '');
    continue when v_name is null and nullif(btrim(coalesce(v_r->>'qty', '')), '') is null;
    if v_name is null then raise exception 'Every sub-component needs a name'; end if;
    if length(v_name) > 80 then raise exception 'Sub-component name is too long: %', left(v_name, 30); end if;
    v_unit := coalesce(nullif(btrim(v_r->>'unit'), ''), 'Pcs');
    if v_unit not in ('Pcs', 'Meter') then raise exception 'Sub-component unit must be Pcs or Meter'; end if;
    begin v_q := nullif(btrim(coalesce(v_r->>'qty', '')), '')::numeric;
    exception when others then raise exception 'Sub-component % needs a number', v_name; end;
    if v_q is null or v_q <= 0 then raise exception 'Sub-component % needs a quantity above 0', v_name; end if;
    if v_unit = 'Pcs' and v_q <> trunc(v_q) then raise exception 'Sub-component % is in pieces — a whole number', v_name; end if;
    if v_q <> round(v_q, 2) then raise exception 'Sub-component %: at most 2 decimals', v_name; end if;
    v_out := v_out || jsonb_build_array(jsonb_build_object('name', v_name, 'unit', v_unit, 'qty', trim_scale(v_q)));
  end loop;
  if jsonb_array_length(v_out) > 40 then raise exception 'At most 40 sub-components on one job'; end if;
  return v_out;
end $$;
revoke all on function public.jw_clean_subcomponents(jsonb) from public, anon;
grant execute on function public.jw_clean_subcomponents(jsonb) to authenticated;

-- save_jobwork_order as it was, plus the sub-components (the lines that name them).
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
      insert into jobwork_materials (order_id, name, unit, per_piece, qty, sort_order)
      values (v_id, btrim(v_m->>'name'), btrim(v_m->>'unit'), v_pp, v_q, v_i) returning id into v_mid;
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

-- The newest fabric PO lines bought for one design: the job form's "Fabric POs" table.
create or replace function public.jw_sku_fabric_lines(p_sku text)
returns table (po_item_id uuid, po_number int, po_date date, status text, vendor_name text, item_name text, fabric_code text,
               component text, unit text, quantity numeric, received_qty numeric)
language sql stable security invoker set search_path = public as $$
  select i.id, o.po_number, coalesce(o.po_date, o.created_at::date), o.status, o.vendor_name, i.item_name,
         nullif(btrim(i.fabric_code), ''), nullif(btrim(i.component), ''), nullif(btrim(i.unit), ''), i.quantity, coalesce(i.received_qty, 0)
    from purchase_order_items i
    join purchase_orders o on o.id = i.po_id
   where regexp_replace(upper(coalesce(i.sku, '')), '[^A-Z0-9]', '', 'g') = regexp_replace(upper(coalesce(p_sku, '')), '[^A-Z0-9]', '', 'g')
     and regexp_replace(upper(coalesce(p_sku, '')), '[^A-Z0-9]', '', 'g') <> ''
     and o.po_type = 'fabric' and o.status not in ('cancelled', 'draft')
     and not (i.cancelled_at is not null and coalesce(i.received_qty, 0) = 0)
   order by coalesce(o.po_date, o.created_at::date) desc, o.created_at desc, i.sort_order
   limit 12
$$;
revoke all on function public.jw_sku_fabric_lines(text) from public, anon;
grant execute on function public.jw_sku_fabric_lines(text) to authenticated;

-- What earlier embroidery jobs listed: the last one of this design (to offer again) and every name used, most used first.
create or replace function public.jw_embroidery_memory(p_sku text)
returns jsonb language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
    'last', (select jsonb_build_object('jw_number', o.jw_number, 'job_date', o.job_date, 'pieces', o.pieces, 'qty_unit', o.qty_unit,
                                       'vendor_name', o.vendor_name, 'component', o.component, 'rows', o.subcomponents)
               from jobwork_orders o
              where o.sku = upper(btrim(coalesce(p_sku, ''))) and o.status <> 'cancelled'
                and jsonb_array_length(o.subcomponents) > 0
              order by o.job_date desc, o.created_at desc limit 1),
    'names', coalesce((select jsonb_agg(name order by uses desc, name)
               from (select e->>'name' as name, count(*) as uses
                       from jobwork_orders o, jsonb_array_elements(o.subcomponents) e
                      where jsonb_array_length(o.subcomponents) > 0
                      group by 1 order by 2 desc, 1 limit 40) t), '[]'::jsonb))
$$;
revoke all on function public.jw_embroidery_memory(text) from public, anon;
grant execute on function public.jw_embroidery_memory(text) to authenticated;
