-- Jobwork and purchase orders — locks the owner asked for on 21 Dec 2026, after the Jobwork deep check.
--
-- WHY
--   1. "A PO cant be cancelled if PO is recieved", and once a job is created the PO stays (no cancelling,
--      no taking it away): cancel_po now refuses a PO that any job (not cancelled) uses — by its PO link or by fabric taken
--      from its lines — and a PO that goods came on. "Close remaining" still ends what is still to come.
--      What came on a PO a job uses can no longer be taken back: a trigger refuses any lowering of a line's
--      received quantity (that is what removing a receipt does). No PO can be erased in the app at all.
--   2. "A payment can be saved twice. This should not happen": a payment now goes through
--      add_jobwork_payment with a key the Pay box makes once. The same key sent again (a retry on a weak
--      network) adds nothing, and a payment recorded by someone else since the box opened is refused
--      until the new balance is seen. It takes the same lock as Bulk pay, so the two never cross.
--   3. "Reopening a closed or cancelled job takes its fabric back without checking. Check first":
--      set_jobwork_status checks, on the job as reopened, that every PO line it lists fabric from still
--      has that much free and that none of its TPs is on another job.
--   4. Send out (owner picked "Lock the material"): a send-out gives everything the job lists and has not
--      gone yet, in one go and never more; rejected pieces going back for rework alone are the one
--      send-out without material. Fabric from a PO line never goes out beyond what came on it. Starting a
--      job from a PO with "Given with the job" hands over everything the job lists, as a Send out does.
--      Once anything went out, the job's material cannot be changed; rate, pieces, dates and
--      sub-components still can.
--
-- The five functions below are the live code (checked by md5) with these rules added.

-- ── Which jobs use a PO: linked to it, or holding fabric from one of its lines (cancelled jobs do not count) ──
create or replace function public.po_jobs(p_po_id uuid)
returns table (jw_number integer) language sql stable security invoker set search_path = public as $$
  select distinct o.jw_number from jobwork_orders o
   where o.status <> 'cancelled'
     and (o.po_id = p_po_id
          or exists (select 1 from jobwork_materials m join purchase_order_items i on i.id = m.po_item_id
                      where m.order_id = o.id and not m.removed and i.po_id = p_po_id))
$$;
revoke all on function public.po_jobs(uuid) from public, anon;
grant execute on function public.po_jobs(uuid) to authenticated;

-- ── What came on a PO a job uses stays: no line's received quantity goes down ──
create or replace function public.po_item_keep_received_for_jobs()
returns trigger language plpgsql security invoker set search_path = public as $$
declare v_jobs text; v_num int;
begin
  select string_agg('JW #' || j.jw_number, ', ' order by j.jw_number) into v_jobs from public.po_jobs(new.po_id) j;
  if v_jobs is not null then
    select po_number into v_num from purchase_orders where id = new.po_id;
    raise exception using errcode = '23514', message = format('PO #%s is used by %s — its receipts cannot be removed or lowered', v_num, v_jobs);
  end if;
  return new;
end $$;
revoke all on function public.po_item_keep_received_for_jobs() from public, anon;
create trigger trg_po_item_keep_received_for_jobs
  before update of received_qty on public.purchase_order_items
  for each row when (new.received_qty < old.received_qty)
  execute function public.po_item_keep_received_for_jobs();

-- ── A payment is saved once ──
alter table public.jobwork_payments add column if not exists client_key uuid;
comment on column public.jobwork_payments.client_key is
  'Made once by the Pay box (21 Dec 2026): the same Save sent twice adds one payment. Empty on older payments and on Bulk pay.';
create unique index if not exists jobwork_payments_client_key_uq on public.jobwork_payments (client_key) where client_key is not null;

create or replace function public.add_jobwork_payment(p_order_id uuid, p_amount numeric, p_pay_date date, p_mode text,
  p_reference text, p_note text, p_key uuid, p_seen_paid numeric)
returns jsonb language plpgsql security invoker set search_path = public as $$
declare v_id uuid; v_jw int; v_paid numeric;
begin
  if p_key is null then raise exception 'Close this box and open Pay again'; end if;
  if coalesce(public.jw_role(), '') not in ('admin', 'manager') then
    raise exception 'Only an admin or manager can record payments';
  end if;
  -- The lock Bulk pay takes for the same job, so a payment here and a Bulk pay run one after the other.
  perform pg_advisory_xact_lock(hashtextextended('jw_pay:' || p_order_id::text, 0));
  select jw_number into v_jw from jobwork_orders where id = p_order_id;
  if not found then raise exception 'Job not found'; end if;
  -- The same Save sent again (a retry on a weak network): the payment is already in, nothing is added.
  select id into v_id from jobwork_payments where client_key = p_key;
  if found then return jsonb_build_object('id', v_id, 'already', true); end if;
  -- Someone recorded a payment on this job since the box was opened (another phone, Bulk pay): see it first.
  select coalesce(sum(amount), 0) into v_paid from jobwork_payments where order_id = p_order_id;
  if p_seen_paid is not null and abs(v_paid - p_seen_paid) > 0.005 then
    raise exception using errcode = '40001',
      message = format('A payment was just recorded on JW #%s — check the new balance before paying again', v_jw);
  end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Enter an amount above 0'; end if;
  if p_amount <> round(p_amount, 2) then raise exception 'Use at most 2 decimals'; end if;
  if p_pay_date is not null and p_pay_date > jw_today() then raise exception 'The date cannot be in the future'; end if;
  insert into jobwork_payments (order_id, amount, pay_date, mode, reference, note, client_key)
  values (p_order_id, p_amount, coalesce(p_pay_date, jw_today()), coalesce(nullif(p_mode, ''), 'cash'),
          nullif(btrim(coalesce(p_reference, '')), ''), nullif(btrim(coalesce(p_note, '')), ''), p_key)
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'already', false);
end $$;
revoke all on function public.add_jobwork_payment(uuid, numeric, date, text, text, text, uuid, numeric) from public, anon;
grant execute on function public.add_jobwork_payment(uuid, numeric, date, text, text, text, uuid, numeric) to authenticated;

-- ── cancel_po: refuses a PO a job uses or goods came on ──
create or replace function public.cancel_po(p_po_id uuid, p_reason text)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_old text; v_num int; v_jobs text;
  v_reason text := nullif(left(btrim(coalesce(p_reason, '')), 200), '');
begin
  perform set_config('app.po_rpc', 'on', true);
  select status, po_number into v_old, v_num from purchase_orders where id = p_po_id for update;
  if not found then raise exception 'Purchase order not found'; end if;
  if v_old = 'cancelled' then raise exception 'This purchase order is already cancelled'; end if;
  if v_old = 'completed' then raise exception 'A completed purchase order cannot be cancelled'; end if;
  -- Owner, 21 Dec 2026: once a job uses the PO, or goods came on it, it stays (Close remaining ends the rest).
  select string_agg('JW #' || j.jw_number, ', ' order by j.jw_number) into v_jobs from public.po_jobs(p_po_id) j;
  if v_jobs is not null then
    raise exception using errcode = '23514', message = format('PO #%s is used by %s — it cannot be cancelled', v_num, v_jobs);
  end if;
  if exists (select 1 from purchase_order_items where po_id = p_po_id and received_qty > 0) then
    raise exception using errcode = '23514',
      message = format('Goods came on PO #%s — it cannot be cancelled. Use Close remaining to stop what is still to come.', v_num);
  end if;
  if coalesce((select role from profiles where id = auth.uid()), '') not in ('admin', 'manager') then
    raise exception 'Only an admin or manager can cancel a purchase order';
  end if;
  if v_reason is null then raise exception 'Say why the order is being cancelled'; end if;
  update purchase_orders set status = 'cancelled', cancelled_by = auth.uid(), cancelled_at = now(), cancel_reason = v_reason,
    modified_by = auth.uid(), updated_at = now()
  where id = p_po_id;
  perform audit_write('purchase_order', 'CANCELLED', p_po_id::text, 'PO #' || v_num || ' cancelled — ' || v_reason);
  return jsonb_build_object('ok', true, 'status', 'cancelled');
end $$;

-- ── set_jobwork_status: a reopen checks the fabric and TPs first ──
create or replace function public.set_jobwork_status(p_order_id uuid, p_status text, p_reason text)
 returns void language plpgsql security invoker set search_path = public
as $$
declare o jobwork_orders%rowtype; v_role text := coalesce(public.jw_role(), ''); v_left numeric;
  v_item uuid; v_all numeric; v_mine numeric; v_recv numeric; v_po int; v_label text; v_u text; v_others text; v_r record;
begin
  select * into o from jobwork_orders where id = p_order_id for update;
  if not found then raise exception 'Job not found'; end if;
  if p_status = o.status then return; end if;
  if p_status = 'closed' then
    if v_role not in ('admin', 'manager', 'operator') then raise exception 'You do not have permission to change jobwork'; end if;
    select o.pieces - coalesce(sum(pcs_ok + pcs_rejected - pcs_rework), 0) into v_left from jobwork_entries where order_id = p_order_id;
    if v_left > 0 and nullif(btrim(p_reason), '') is null then
      raise exception 'Say why the job is closed with % % still pending', trim_scale(v_left), case when o.qty_unit = 'm' then 'm' else 'piece(s)' end;
    end if;
  elsif p_status = 'cancelled' then
    if v_role not in ('admin', 'manager') then raise exception 'Only an admin or manager can cancel a job'; end if;
    if exists (select 1 from jobwork_entries where order_id = p_order_id) or exists (select 1 from jobwork_payments where order_id = p_order_id) then
      raise exception 'This job already has movements or payments — close it instead of cancelling';
    end if;
  elsif p_status = 'open' then
    if v_role not in ('admin', 'manager') then raise exception 'Only an admin or manager can reopen a job'; end if;
  else
    raise exception 'Unknown status';
  end if;
  update jobwork_orders set status = p_status,
    close_reason = case when p_status = 'open' then null else nullif(btrim(p_reason), '') end,
    closed_at = case when p_status = 'open' then null else now() end,
    closed_by = case when p_status = 'open' then null else auth.uid() end
  where id = p_order_id;
  -- Reopened (owner, 21 Dec 2026: "Check first"): the fabric and TPs the job lists must still be free. Checked
  -- on the job as reopened, so it counts the way an open job holds fabric (what it lists, or more if more went out).
  if p_status = 'open' then
    -- The same lock order as saving a job, so a reopen and a save of the same fabric run one after the other.
    for v_item in select distinct m.po_item_id from jobwork_materials m
                   where m.order_id = p_order_id and not m.removed and m.po_item_id is not null order by 1 loop
      perform pg_advisory_xact_lock(hashtextextended('jw_po_item:' || v_item::text, 0));
    end loop;
    -- A TP is on one job only.
    select m.name, m.po_tp_no, o2.jw_number as other into v_r
      from jobwork_materials m
      join jobwork_materials x on x.po_receipt_id = m.po_receipt_id and x.po_tp_no = m.po_tp_no and x.order_id <> m.order_id and not x.removed
      join jobwork_orders o2 on o2.id = x.order_id and o2.status <> 'cancelled'
     where m.order_id = p_order_id and not m.removed and m.po_receipt_id is not null
     order by o2.jw_number limit 1;
    if found then
      raise exception using errcode = '23514',
        message = format('JW #%s cannot be reopened: TP %s of %s is now on JW #%s', o.jw_number, v_r.po_tp_no, v_r.name, v_r.other);
    end if;
    select m.name, m.po_tp_no into v_r from jobwork_materials m
     where m.order_id = p_order_id and not m.removed and m.po_receipt_id is not null
       and not exists (select 1 from purchase_order_receipts r where r.id = m.po_receipt_id) limit 1;
    if found then
      raise exception using errcode = '23514',
        message = format('JW #%s cannot be reopened: the PO receipt of %s (TP %s) is no longer there', o.jw_number, v_r.name, v_r.po_tp_no);
    end if;
    -- Each PO line: what every job holds, this one included, never passes what arrived.
    for v_item in select distinct m.po_item_id from jobwork_materials m
                   where m.order_id = p_order_id and not m.removed and m.po_item_id is not null order by 1 loop
      select coalesce(sum(h.holder_qty), 0), coalesce(sum(h.holder_qty) filter (where h.holder_order = p_order_id), 0)
        into v_all, v_mine from public.jw_po_item_holders(v_item) h;
      select coalesce(i.received_qty, 0), po.po_number, i.item_name || coalesce(' · ' || nullif(btrim(i.fabric_code), ''), ''),
             case lower(btrim(coalesce(i.unit, ''))) when 'meter' then ' m' when 'meters' then ' m' when 'mtr' then ' m'
               when 'pcs' then ' pcs' when '' then '' else ' ' || lower(btrim(i.unit)) end
        into v_recv, v_po, v_label, v_u
        from purchase_order_items i join purchase_orders po on po.id = i.po_id where i.id = v_item;
      continue when v_all <= v_recv + 0.0005;
      select string_agg('JW #' || h.holder_jw, ', ' order by h.holder_jw) into v_others
        from public.jw_po_item_holders(v_item) h where h.holder_order <> p_order_id and h.holder_qty > 0;
      raise exception using errcode = '23514', message = format('JW #%s cannot be reopened: it lists %s of %s from PO #%s, but only %s is free%s',
        o.jw_number, trim_scale(round(v_mine, 3))::text || v_u, v_label, v_po,
        trim_scale(round(greatest(v_recv - (v_all - v_mine), 0), 3))::text || v_u,
        case when v_others is null then '' else ' — the rest is on ' || v_others end);
    end loop;
  end if;
  perform audit_write('jobwork', upper(p_status), p_order_id::text,
    'JW #' || o.jw_number || ' — ' || o.status || ' → ' || p_status || coalesce(' (' || nullif(btrim(p_reason), '') || ')', ''));
end $$;

-- ── add_jobwork_entry: Send out gives everything still to go, never more ──
CREATE OR REPLACE FUNCTION public.add_jobwork_entry(p_order_id uuid, p_kind text, p_date date, p_pcs_ok numeric, p_pcs_rejected numeric, p_pcs_rework numeric, p_note text, p_lines jsonb, p_challan_no text DEFAULT NULL, p_subs jsonb DEFAULT '[]'::jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  o jobwork_orders%rowtype; v_id uuid; v_l jsonb; v_qty numeric; v_mat uuid; v_name text;
  v_ok numeric := coalesce(p_pcs_ok, 0); v_rej numeric := coalesce(p_pcs_rejected, 0); v_rew numeric := coalesce(p_pcs_rework, 0);
  v_remaining numeric; v_rej_held numeric; v_sent numeric; v_back numeric; v_lines int := 0;
  -- Send out (owner, 21 Dec 2026): what a row lists, and the first row still left to go.
  v_lq numeric; v_lpp numeric; v_lu text; v_listed numeric; v_left_name text; v_left numeric;
  v_item uuid; v_all numeric; v_recv numeric; v_pono int; v_label text;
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
    select name, qty, per_piece, unit into v_name, v_lq, v_lpp, v_lu from jobwork_materials where id = v_mat and order_id = p_order_id and not removed;
    if v_name is null then raise exception 'Material not found on this job'; end if;
    if p_kind = 'in' then
      select coalesce(sum(l.qty) filter (where e.kind = 'out'), 0), coalesce(sum(l.qty) filter (where e.kind = 'in'), 0)
        into v_sent, v_back from jobwork_entry_lines l join jobwork_entries e on e.id = l.entry_id where l.material_id = v_mat;
      if v_back + v_qty > v_sent then
        raise exception 'More % returned than was sent (sent %, already back %)', v_name, v_sent, v_back;
      end if;
    end if;
    -- Send out gives what the job lists and has not gone yet, never more (owner, 21 Dec 2026).
    if p_kind = 'out' then
      select coalesce(sum(l.qty), 0) into v_sent from jobwork_entry_lines l join jobwork_entries e on e.id = l.entry_id
       where l.material_id = v_mat and e.kind = 'out';
      v_listed := coalesce(v_lq, v_lpp * o.pieces);
      if v_listed is null then
        raise exception using errcode = '23514', message = format('%s has no quantity on the job — add it under Edit job first', v_name);
      end if;
      if v_qty > v_listed - v_sent + 0.001 then
        raise exception using errcode = '23514', message = case when v_listed - v_sent <= 0.001
          then format('All %s %s of %s already went out', trim_scale(round(v_listed, 3)), case lower(coalesce(v_lu, '')) when 'meter' then 'm' else lower(coalesce(v_lu, '')) end, v_name)
          else format('Only %s %s of %s is left to send — the job lists %s', trim_scale(round(v_listed - v_sent, 3)), case lower(coalesce(v_lu, '')) when 'meter' then 'm' else lower(coalesce(v_lu, '')) end, v_name,
                      trim_scale(round(v_listed, 3))) end;
      end if;
    end if;
    insert into jobwork_entry_lines (entry_id, material_id, qty) values (v_id, v_mat, v_qty);
    v_lines := v_lines + 1;
  end loop;

  -- Fabric from a PO line never goes out beyond what came on it, whichever job holds the rest (owner, 21 Dec 2026).
  if p_kind = 'out' and v_lines > 0 then
    for v_item in select distinct m.po_item_id from jobwork_entry_lines l join jobwork_materials m on m.id = l.material_id
                   where l.entry_id = v_id and m.po_item_id is not null order by 1 loop
      perform pg_advisory_xact_lock(hashtextextended('jw_po_item:' || v_item::text, 0));
      select coalesce(sum(h.holder_qty), 0) into v_all from public.jw_po_item_holders(v_item) h;
      select coalesce(i.received_qty, 0), po.po_number, i.item_name || coalesce(' · ' || nullif(btrim(i.fabric_code), ''), '')
        into v_recv, v_pono, v_label from purchase_order_items i join purchase_orders po on po.id = i.po_id where i.id = v_item;
      if v_all > v_recv + 0.001 then
        raise exception using errcode = '23514',
          message = format('Only %s of %s came on PO #%s — this send-out would give more than that', trim_scale(round(v_recv, 3)), v_label, v_pono);
      end if;
    end loop;
  end if;
  -- Send out hands over all the material at once (owner, 21 Dec 2026): a send-out leaves nothing the job lists
  -- behind. Rejected pieces going back for rework, with no material, are the one send-out that carries none.
  if p_kind = 'out' and not (v_lines = 0 and v_rew > 0) then
    select m.name, round(coalesce(m.qty, m.per_piece * o.pieces) - coalesce(s.sent, 0), 3), m.unit
      into v_left_name, v_left, v_lu
      from jobwork_materials m
      cross join lateral (select sum(l.qty) as sent from jobwork_entry_lines l join jobwork_entries e on e.id = l.entry_id
                           where l.material_id = m.id and e.kind = 'out') s
     where m.order_id = p_order_id and not m.removed and coalesce(m.qty, m.per_piece * o.pieces) - coalesce(s.sent, 0) > 0.001
     order by m.sort_order limit 1;
    if v_left_name is not null then
      raise exception using errcode = '23514', message = format('Send out hands over all the material at once — %s %s of %s is still to go',
        trim_scale(v_left), case lower(coalesce(v_lu, '')) when 'meter' then 'm' else lower(coalesce(v_lu, '')) end, v_left_name);
    end if;
  end if;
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

-- ── save_jobwork_order: the material stays as it went once the job went out ──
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
  -- What came back of each sub-component, checked against the edit (owner, 18 Dec 2026).
  v_sb record; v_sq numeric; v_su text; v_suw text;
  -- A new material row can be one fabric line of a PO, or one TP of a PO receipt (picked from "Fabric POs").
  v_link_item uuid; v_link_receipt uuid; v_link_tp int; v_tps numeric[]; v_jw int;
  -- What arrived on that PO line, and who holds it (jw_po_item_holders) — checked once the rows are saved.
  v_recv numeric; v_po_no int; v_label text; v_u text;
  v_items uuid[] := '{}'; v_item uuid; v_before jsonb := '{}';
  v_mine numeric; v_rows int; v_others_q numeric; v_others_n int; v_one int; v_others text; v_cap numeric;
  -- The day the job first went out: from then on its material stays as it went (owner, 21 Dec 2026).
  v_sent_on date;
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
    select min(entry_date) into v_sent_on from jobwork_entries where order_id = v_id and kind = 'out';
    select coalesce(sum(pcs_ok + pcs_rejected - pcs_rework), 0) into v_done from jobwork_entries where order_id = v_id;
    if v_pieces < v_done then raise exception 'The quantity cannot be below the % already received', trim_scale(v_done); end if;
    if v_unit = 'pcs' and exists (select 1 from jobwork_entries where order_id = v_id
        and (pcs_ok <> trunc(pcs_ok) or pcs_rejected <> trunc(pcs_rejected) or pcs_rework <> trunc(pcs_rework))) then
      raise exception 'This job already has part quantities — it must stay in meters';
    end if;
    -- Sub-components that came back stay as they came (owner, 18 Dec 2026): each keeps its name and unit, and
    -- is never set below what came back. Matched by name, as Receive matches them.
    if v_has_subs then
      for v_sb in select lower(btrim(z->>'name')) as k, min(btrim(z->>'name')) as name, min(z->>'unit') as unit, sum((z->>'qty')::numeric) as back
                    from jobwork_entries e cross join lateral jsonb_array_elements(coalesce(e.subs, '[]'::jsonb)) z
                   where e.order_id = v_id and e.kind = 'in'
                   group by 1 loop
        continue when coalesce(v_sb.back, 0) <= 0;
        v_suw := case v_sb.unit when 'Meter' then 'm' when 'Head' then 'heads' else 'pcs' end;
        select sum((y->>'qty')::numeric), min(y->>'unit') into v_sq, v_su
          from jsonb_array_elements(v_subs) y where lower(btrim(y->>'name')) = v_sb.k;
        if v_sq is null then
          raise exception using errcode = '23514',
            message = format('%s already came back (%s %s) — it cannot be taken off or renamed', v_sb.name, trim_scale(v_sb.back), v_suw);
        end if;
        if v_su is distinct from v_sb.unit then
          raise exception using errcode = '23514', message = format('%s already came back in %s — its unit cannot change', v_sb.name, v_suw);
        end if;
        if v_sq < v_sb.back - 0.0005 then
          raise exception using errcode = '23514',
            message = format('%s cannot be below the %s %s that already came back', v_sb.name, trim_scale(v_sb.back), v_suw);
        end if;
      end loop;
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
      if v_sent_on is not null then
        raise exception using errcode = '23514', message = format('The material of JW #%s went out on %s — it cannot be changed', v_old.jw_number, to_char(v_sent_on, 'DD Mon'));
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
      if v_sent_on is not null and (v_r.removed or v_r.name <> btrim(v_m->>'name') or v_r.unit <> btrim(v_m->>'unit')
          or v_r.qty is distinct from v_q or v_r.per_piece is distinct from v_pp) then
        raise exception using errcode = '23514', message = format('The material of JW #%s went out on %s — it cannot be changed', v_old.jw_number, to_char(v_sent_on, 'DD Mon'));
      end if;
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

  if v_sent_on is not null and exists (select 1 from jobwork_materials where order_id = v_id and not removed and not (id = any (v_keep))) then
    raise exception using errcode = '23514', message = format('The material of JW #%s went out on %s — it cannot be changed', v_old.jw_number, to_char(v_sent_on, 'DD Mon'));
  end if;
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

-- ── start_jobwork_from_po: "Given with the job" hands over everything the job lists ──
create or replace function public.start_jobwork_from_po(p_po_id uuid, p_order jsonb, p_materials jsonb, p_handover boolean)
 returns uuid
 language plpgsql
 set search_path to 'public'
as $function$
declare
  v_po purchase_orders%rowtype; v_m jsonb; v_i int := 0; v_item purchase_order_items%rowtype; v_send numeric; v_left numeric;
  v_id uuid; v_lines jsonb := '[]'::jsonb; v_given numeric := 0; v_jw int; v_label text;
begin
  if coalesce(public.jw_role(), '') not in ('admin', 'manager', 'operator') then
    raise exception 'You do not have permission to change jobwork';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('jw_po:' || p_po_id::text, 0));
  select * into v_po from purchase_orders where id = p_po_id;
  if not found then raise exception 'Purchase order not found'; end if;
  if v_po.po_type <> 'fabric' then raise exception 'Only a fabric purchase order can start a jobwork'; end if;
  if v_po.status not in ('partially_received', 'completed', 'closed') then
    raise exception 'PO #% has no fabric received yet', v_po.po_number;
  end if;
  -- Every fabric line must belong to this PO; a hand-over never exceeds what arrived minus what earlier jobs hold.
  for v_m in select value from jsonb_array_elements(coalesce(p_materials, '[]'::jsonb)) loop
    continue when nullif(v_m->>'po_item_id', '') is null;
    select * into v_item from purchase_order_items where id = (v_m->>'po_item_id')::uuid and po_id = p_po_id;
    if not found then raise exception 'That fabric is not part of PO #%', v_po.po_number; end if;
    v_send := coalesce(nullif(v_m->>'send_qty', '')::numeric, 0);
    if v_send < 0 then raise exception 'Quantities cannot be negative'; end if;
    if p_handover and v_send > 0 then
      v_left := v_item.received_qty - po_item_carried(v_item.id);
      if v_send > v_left + 0.0001 then
        v_label := v_item.item_name || coalesce(' · ' || nullif(btrim(v_item.fabric_code), ''), '');
        raise exception 'Only % of % is left from PO #%', trim_scale(greatest(v_left, 0)), v_label, v_po.po_number;
      end if;
    end if;
  end loop;

  v_id := save_jobwork_order(null, p_order, p_materials);
  update jobwork_orders set po_id = p_po_id where id = v_id;
  -- save_jobwork_order numbers the materials 1, 2, 3 … in the order given.
  update jobwork_materials m set po_item_id = nullif(p_materials->(m.sort_order - 1)->>'po_item_id', '')::uuid
  where m.order_id = v_id;

  if p_handover then
    -- Owner, 21 Dec 2026 ("Lock the material"): the hand-over gives everything the job lists, in one go, as a Send out does.
    select coalesce(jsonb_agg(jsonb_build_object('material_id', m.id, 'qty', round(coalesce(m.qty, m.per_piece * o.pieces), 3)) order by m.sort_order), '[]'::jsonb),
           coalesce(sum(round(coalesce(m.qty, m.per_piece * o.pieces), 3)), 0)
      into v_lines, v_given
      from jobwork_materials m join jobwork_orders o on o.id = m.order_id
     where m.order_id = v_id and not m.removed and round(coalesce(m.qty, m.per_piece * o.pieces), 3) > 0;
    if jsonb_array_length(v_lines) > 0 then
      -- Handed over on the job's date (today when none was picked).
      perform add_jobwork_entry(v_id, 'out', nullif(p_order->>'job_date', '')::date, 0, 0, 0, 'Fabric from PO #' || v_po.po_number, v_lines);
    end if;
  end if;

  select jw_number into v_jw from jobwork_orders where id = v_id;
  perform audit_write('purchase_order', 'JOBWORK', p_po_id::text,
    'PO #' || v_po.po_number || ' — JW #' || v_jw || ' started' || case when v_given > 0 then ' (' || inr_text(v_given) || ' given with it)' else '' end);
  return v_id;
end $function$;
