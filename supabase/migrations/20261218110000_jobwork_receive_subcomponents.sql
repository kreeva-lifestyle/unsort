-- Jobwork — an embroidery receipt records what came back of each sub-component.
--
-- WHY (owner, 18 Dec 2026, with a screenshot of the Receive box on an
-- embroidery job): "Receive for job work > embroidery should also have
-- receiving of sub-components whichever is created for that sku. Should also
-- show how many subcomponents units were given to make."
--
-- WHAT
--   1. jobwork_entries.subs: on a receipt, what came back of each of the job's
--      sub-components, [{name, unit, qty}] named as on the job; [] otherwise
--      (send-outs, and every entry before today).
--   2. add_jobwork_entry gains p_subs (default []). As with p_challan_no on
--      16 Dec, the 9-argument version is renamed add_jobwork_entry_9arg_retired
--      and loses its execute right first, so a call without the new argument
--      (a screen still on the old build, start_jobwork_from_po) reaches the new
--      one unchanged. The body is the old one plus the sub-components: each
--      must be one of the job's, counted in whole pieces or heads (meters to 2
--      decimals), and all receipts together can never pass what was given to
--      make ("Only 48 pcs of Kali still to come — 96 pcs were given to make").
--      A receipt may carry only sub-components. They are named in the audit row.
-- No other function or data changes; RLS on jobwork_entries is unchanged (a new
-- column of the same rows).

alter table public.jobwork_entries add column if not exists subs jsonb not null default '[]'::jsonb;
alter table public.jobwork_entries
  add constraint jobwork_entries_subs_array check (jsonb_typeof(subs) = 'array');

alter function public.add_jobwork_entry(uuid, text, date, numeric, numeric, numeric, text, jsonb, text) rename to add_jobwork_entry_9arg_retired;
revoke all on function public.add_jobwork_entry_9arg_retired(uuid, text, date, numeric, numeric, numeric, text, jsonb, text) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.add_jobwork_entry(p_order_id uuid, p_kind text, p_date date, p_pcs_ok numeric, p_pcs_rejected numeric, p_pcs_rework numeric, p_note text, p_lines jsonb, p_challan_no text DEFAULT NULL, p_subs jsonb DEFAULT '[]'::jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  o jobwork_orders%rowtype; v_id uuid; v_l jsonb; v_qty numeric; v_mat uuid; v_name text;
  v_ok numeric := coalesce(p_pcs_ok, 0); v_rej numeric := coalesce(p_pcs_rejected, 0); v_rew numeric := coalesce(p_pcs_rework, 0);
  v_remaining numeric; v_rej_held numeric; v_sent numeric; v_back numeric; v_lines int := 0;
  v_challan text := nullif(btrim(coalesce(p_challan_no, '')), '');
  -- Sub-components received (an embroidery job): what came back of each, as saved on the entry.
  v_s record; v_sname text; v_su text; v_uw text; v_make numeric; v_sback numeric; v_subs jsonb := '[]'::jsonb;
begin
  if coalesce(public.jw_role(), '') not in ('admin', 'manager', 'operator') then
    raise exception 'You do not have permission to change jobwork';
  end if;
  select * into o from jobwork_orders where id = p_order_id for update;
  if not found then raise exception 'Job not found'; end if;
  if o.status <> 'open' then raise exception 'This job is % — reopen it to make changes', o.status; end if;
  if p_kind not in ('out', 'in') then raise exception 'Unknown movement'; end if;
  if v_ok < 0 or v_rej < 0 or v_rew < 0 then raise exception 'Quantities cannot be negative'; end if;
  if o.qty_unit = 'pcs' and (v_ok <> trunc(v_ok) or v_rej <> trunc(v_rej) or v_rew <> trunc(v_rew)) then
    raise exception 'Pieces must be whole numbers';
  end if;
  if v_ok <> round(v_ok, 2) or v_rej <> round(v_rej, 2) or v_rew <> round(v_rew, 2) then
    raise exception 'Use at most 2 decimals';
  end if;
  if p_date is not null and p_date > jw_today() then raise exception 'The date cannot be in the future'; end if;
  if length(v_challan) > 40 then raise exception 'The challan number is too long (at most 40 characters)'; end if;

  select o.pieces - coalesce(sum(pcs_ok + pcs_rejected - pcs_rework), 0), coalesce(sum(pcs_rejected - pcs_rework), 0)
    into v_remaining, v_rej_held from jobwork_entries where order_id = p_order_id;
  if p_kind = 'in' and v_ok + v_rej > v_remaining then
    raise exception 'Only % % still with the jobworker', trim_scale(v_remaining), case when o.qty_unit = 'm' then 'm' else 'piece(s)' end;
  end if;
  if p_kind = 'out' and v_rew > v_rej_held then
    raise exception 'Only % rejected % can go back for rework', trim_scale(v_rej_held), case when o.qty_unit = 'm' then 'm' else 'piece(s)' end;
  end if;

  -- Sub-components that came back (owner, 18 Dec 2026): each must be one of the job's, counted as it is
  -- (whole pieces or heads, meters to 2 decimals), and all receipts together never pass what was given to make.
  -- The job row is locked above, so two receipts of the same job are checked one after the other.
  for v_s in select lower(btrim(x->>'name')) as k, min(btrim(x->>'name')) as name, sum(nullif(btrim(x->>'qty'), '')::numeric) as qty
               from jsonb_array_elements(case when jsonb_typeof(p_subs) = 'array' then p_subs else '[]'::jsonb end) x
              group by 1 loop
    continue when v_s.qty is null or v_s.qty = 0;
    if p_kind <> 'in' then raise exception 'Sub-components are recorded when they come back (Receive)'; end if;
    if v_s.qty < 0 then raise exception 'Quantities cannot be negative'; end if;
    select min(btrim(y->>'name')), min(y->>'unit'), sum((y->>'qty')::numeric) into v_sname, v_su, v_make
      from jsonb_array_elements(coalesce(o.subcomponents, '[]'::jsonb)) y where lower(btrim(y->>'name')) = v_s.k;
    if v_make is null then raise exception '% is not a sub-component of this job', v_s.name; end if;
    v_uw := case v_su when 'Meter' then 'm' when 'Head' then 'heads' else 'pcs' end;
    if v_su in ('Pcs', 'Head') and v_s.qty <> trunc(v_s.qty) then
      raise exception '% is counted in whole %', v_sname, case when v_su = 'Head' then 'heads' else 'pieces' end;
    end if;
    if v_s.qty <> round(v_s.qty, 2) then raise exception 'Use at most 2 decimals'; end if;
    select coalesce(sum((z->>'qty')::numeric), 0) into v_sback
      from jobwork_entries e cross join lateral jsonb_array_elements(e.subs) z
     where e.order_id = p_order_id and e.kind = 'in' and lower(btrim(z->>'name')) = v_s.k;
    if v_sback + v_s.qty > v_make + 0.0005 then
      raise exception '%', case when v_make - v_sback <= 0.0005
        then format('All %s %s of %s already came back', trim_scale(v_make), v_uw, v_sname)
        else format('Only %s %s of %s still to come — %s %s were given to make', trim_scale(round(v_make - v_sback, 2)), v_uw, v_sname, trim_scale(v_make), v_uw) end
        using errcode = '23514';
    end if;
    v_subs := v_subs || jsonb_build_array(jsonb_build_object('name', v_sname, 'unit', v_su, 'qty', v_s.qty));
  end loop;

  insert into jobwork_entries (order_id, kind, entry_date, pcs_ok, pcs_rejected, pcs_rework, note, challan_no, subs)
  values (p_order_id, p_kind, coalesce(p_date, jw_today()),
    case when p_kind = 'in' then v_ok else 0 end, case when p_kind = 'in' then v_rej else 0 end,
    case when p_kind = 'out' then v_rew else 0 end, nullif(btrim(p_note), ''), v_challan, v_subs)
  returning id into v_id;

  for v_l in select * from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) loop
    v_qty := (v_l->>'qty')::numeric;
    continue when v_qty is null or v_qty = 0;
    if v_qty < 0 then raise exception 'Quantities cannot be negative'; end if;
    v_mat := (v_l->>'material_id')::uuid;
    select name into v_name from jobwork_materials where id = v_mat and order_id = p_order_id and not removed;
    if v_name is null then raise exception 'Material not found on this job'; end if;
    if p_kind = 'in' then
      select coalesce(sum(l.qty) filter (where e.kind = 'out'), 0), coalesce(sum(l.qty) filter (where e.kind = 'in'), 0)
        into v_sent, v_back from jobwork_entry_lines l join jobwork_entries e on e.id = l.entry_id where l.material_id = v_mat;
      if v_back + v_qty > v_sent then
        raise exception 'More % returned than was sent (sent %, already back %)', v_name, v_sent, v_back;
      end if;
    end if;
    insert into jobwork_entry_lines (entry_id, material_id, qty) values (v_id, v_mat, v_qty);
    v_lines := v_lines + 1;
  end loop;

  -- An empty OUT is the hand-over itself (a job with no materials to track),
  -- allowed once: the first send-out. Any other empty movement is a mistake.
  if v_lines = 0 and v_ok + v_rej + v_rew = 0 and jsonb_array_length(v_subs) = 0 and not (p_kind = 'out' and not exists (
      select 1 from jobwork_entries where order_id = p_order_id and kind = 'out' and id <> v_id)) then
    raise exception 'Nothing to record — enter pieces, a sub-component or a material quantity';
  end if;
  perform audit_write('jobwork', case when p_kind = 'out' then 'SEND' else 'RECEIVE' end, p_order_id::text,
    'JW #' || o.jw_number || ' — ' || case when p_kind = 'out' then 'sent out' else 'received ' || trim_scale(v_ok) || ' OK, ' || trim_scale(v_rej) || ' rejected' end
    || coalesce(' · challan ' || v_challan, '')
    || coalesce(' · ' || (select string_agg((x->>'name') || ' ' || trim_scale((x->>'qty')::numeric) || ' '
         || case x->>'unit' when 'Meter' then 'm' when 'Head' then 'heads' else 'pcs' end, ', ') from jsonb_array_elements(v_subs) x), ''));
  return v_id;
end $function$;

revoke all on function public.add_jobwork_entry(uuid, text, date, numeric, numeric, numeric, text, jsonb, text, jsonb) from public, anon;
grant execute on function public.add_jobwork_entry(uuid, text, date, numeric, numeric, numeric, text, jsonb, text, jsonb) to authenticated;
