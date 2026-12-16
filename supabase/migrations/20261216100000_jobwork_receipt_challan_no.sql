-- Jobwork — the jobworker's challan / invoice number on a receipt.
--
-- WHY (owner, 16 Dec 2026, on the Receive box): "Field to enter
-- invoice/challan number while receiving jobwork."
--
-- WHAT
--   1. jobwork_entries.challan_no: the number on the jobworker's challan or
--      invoice (at most 40 characters), kept apart from the note so it can be
--      shown and looked up. Old entries have none.
--   2. add_jobwork_entry gains p_challan_no (default null). Adding an
--      argument makes a second function of the same name, and a call without
--      the new argument would then match both. So the 8-argument version is
--      renamed add_jobwork_entry_8arg_retired first and loses its execute
--      right (the way add_jobwork_entry_int_retired was retired), and the new
--      one is the only add_jobwork_entry: a screen still on the old build,
--      and start_jobwork_from_po (8 arguments), reach it unchanged. The body
--      is the old one plus the challan number (saved, and named in the audit
--      row).
--   3. An index to find the same challan number again (the Receive box says
--      when it was already recorded for that jobworker).

alter table public.jobwork_entries add column if not exists challan_no text;
alter table public.jobwork_entries
  add constraint jobwork_entries_challan_no_len check (challan_no is null or length(challan_no) <= 40);
create index if not exists jobwork_entries_challan_idx on public.jobwork_entries (lower(challan_no)) where challan_no is not null;

alter function public.add_jobwork_entry(uuid, text, date, numeric, numeric, numeric, text, jsonb) rename to add_jobwork_entry_8arg_retired;
revoke all on function public.add_jobwork_entry_8arg_retired(uuid, text, date, numeric, numeric, numeric, text, jsonb) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.add_jobwork_entry(p_order_id uuid, p_kind text, p_date date, p_pcs_ok numeric, p_pcs_rejected numeric, p_pcs_rework numeric, p_note text, p_lines jsonb, p_challan_no text DEFAULT NULL)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  o jobwork_orders%rowtype; v_id uuid; v_l jsonb; v_qty numeric; v_mat uuid; v_name text;
  v_ok numeric := coalesce(p_pcs_ok, 0); v_rej numeric := coalesce(p_pcs_rejected, 0); v_rew numeric := coalesce(p_pcs_rework, 0);
  v_remaining numeric; v_rej_held numeric; v_sent numeric; v_back numeric; v_lines int := 0;
  v_challan text := nullif(btrim(coalesce(p_challan_no, '')), '');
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

  insert into jobwork_entries (order_id, kind, entry_date, pcs_ok, pcs_rejected, pcs_rework, note, challan_no)
  values (p_order_id, p_kind, coalesce(p_date, jw_today()),
    case when p_kind = 'in' then v_ok else 0 end, case when p_kind = 'in' then v_rej else 0 end,
    case when p_kind = 'out' then v_rew else 0 end, nullif(btrim(p_note), ''), v_challan)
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
  if v_lines = 0 and v_ok + v_rej + v_rew = 0 and not (p_kind = 'out' and not exists (
      select 1 from jobwork_entries where order_id = p_order_id and kind = 'out' and id <> v_id)) then
    raise exception 'Nothing to record — enter pieces or a material quantity';
  end if;
  perform audit_write('jobwork', case when p_kind = 'out' then 'SEND' else 'RECEIVE' end, p_order_id::text,
    'JW #' || o.jw_number || ' — ' || case when p_kind = 'out' then 'sent out' else 'received ' || trim_scale(v_ok) || ' OK, ' || trim_scale(v_rej) || ' rejected' end
    || coalesce(' · challan ' || v_challan, ''));
  return v_id;
end $function$;
revoke all on function public.add_jobwork_entry(uuid, text, date, numeric, numeric, numeric, text, jsonb, text) from public, anon;
grant execute on function public.add_jobwork_entry(uuid, text, date, numeric, numeric, numeric, text, jsonb, text) to authenticated;
