-- Flow — statuses follow the work, and four rules that stop a wrong click.
--
-- WHY (owner, 9 Dec 2026)
--   1. "If jobwork or PO is received than status should be done. If PO/Jobwork
--      is not received than status will be In Progress. This should be
--      automatic and not human inference." Until now a step linked to a
--      purchase order or to job work took its numbers from the order only
--      when somebody opened the pipeline, and anyone could set its status by
--      hand. Now the database keeps both, the moment the order changes.
--   2. "To start pipeline Its compulsory To link PO/job work. else don't allow."
--   3. "Do not allow mark as done pipeline untill every SETS are cleared as per
--      planned pc."
--   4. A tailor who was given 24 pieces: QC must not be able to receive 25.
--      The floor's QC screen already refuses it (flow_floor_qc). A receipt
--      typed on the pipeline screen was not checked at all.
--
-- HOW
--   1. flow_link_state() says what an order means for its step: Done = what
--      has arrived (the PO lines' received quantity; a job's pieces back OK),
--      status = Done when the PO is completed or closed / the job is closed,
--      else In progress. Trigger flow_step_link_guard writes that onto a
--      linked step on every save, so a status typed by hand cannot stay.
--      Trigger flow_link_touch on purchase_orders, purchase_order_items,
--      jobwork_orders and jobwork_entries re-saves the linked steps whenever
--      the order changes. It can never stop a receipt: a failure inside it is
--      only logged.
--      Not covered yet: a job work entry that is taken back. The step catches
--      up on its next save or when the pipeline is opened (TASK.md).
--   2 + 3. Trigger flow_pipeline_status_guard on flow_pipelines.
--      Running: refused while a Purchase order or Job work step has no order
--      linked. A pipeline with no such step can start.
--      Done: refused while the sets are short of the plan. The sets are
--      counted at the last step that counts them: Ready stock when the
--      pipeline has one, else QC (whole sets). The plan is the pipeline's
--      pieces, else that step's planned number. With no plan, or with neither
--      step, nothing is refused. Cancelled is never refused.
--   4. Trigger flow_qc_receipts_card_limit on flow_qc_receipts, for receipts
--      that do not come from a floor phone (those are checked by
--      flow_floor_qc, which also knows which job the tailor is on): the
--      giver's stitching cards for that piece, size by size, are the limit.
--      A giver with no card for the piece (a job worker, the store) is not
--      limited.
--
-- No new table and no new column. Every function here is SECURITY INVOKER
-- except the two that read orders for a floor phone's save as well
-- (flow_link_state, flow_step_link_guard) and the one that must be able to
-- write a step whoever receives the order (flow_link_touch); none of the three
-- can be called from a client.

-- ── 1 · A linked step follows its order ─────────────────────────────────────
create or replace function public.flow_link_state(p_po uuid, p_jw uuid)
returns table (done numeric, status text)
language sql stable security definer set search_path = public as $$
  select coalesce((select sum(i.received_qty) from purchase_order_items i where i.po_id = o.id), 0)::numeric,
         case when o.status in ('completed', 'closed') then 'done' else 'active' end
    from purchase_orders o where o.id = p_po
  union all
  select coalesce((select sum(e.pcs_ok) from jobwork_entries e where e.order_id = j.id), 0)::numeric,
         case when j.status = 'closed' then 'done' else 'active' end
    from jobwork_orders j where p_po is null and j.id = p_jw
  limit 1
$$;
revoke all on function public.flow_link_state(uuid, uuid) from public, anon, authenticated;

create or replace function public.flow_step_link_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare v record;
begin
  if new.po_id is null and new.jobwork_order_id is null then return new; end if;
  select * into v from public.flow_link_state(new.po_id, new.jobwork_order_id);
  if not found then return new; end if;
  new.qty_done := greatest(v.done, 0);
  if new.status is distinct from v.status then
    new.status := v.status;
    new.stuck_reason := null; new.stuck_note := null; new.stuck_by := null; new.stuck_at := null;
  end if;
  return new;
end $$;
revoke all on function public.flow_step_link_guard() from public, anon, authenticated;
create trigger flow_step_link_guard before insert or update on public.flow_steps
  for each row execute function public.flow_step_link_guard();

-- The order changed: save its linked steps again, so the guard above reads
-- the order afresh. Flow must never stop a receipt, so a failure here is
-- logged and the order's own save goes through.
create or replace function public.flow_link_touch()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  begin
    if tg_table_name = 'purchase_orders' then
      update flow_steps set updated_at = now() where po_id = new.id;
    elsif tg_table_name = 'purchase_order_items' then
      update flow_steps set updated_at = now() where po_id = new.po_id;
    elsif tg_table_name = 'jobwork_orders' then
      update flow_steps set updated_at = now() where jobwork_order_id = new.id;
    elsif tg_table_name = 'jobwork_entries' then
      update flow_steps set updated_at = now() where jobwork_order_id = new.order_id;
    end if;
  exception when others then
    raise warning 'flow_link_touch on %: % (%)', tg_table_name, sqlerrm, sqlstate;
  end;
  return null;
end $$;
revoke all on function public.flow_link_touch() from public, anon, authenticated;

create trigger flow_link_touch after update of status on public.purchase_orders
  for each row when (old.status is distinct from new.status) execute function public.flow_link_touch();
create trigger flow_link_touch after update of received_qty on public.purchase_order_items
  for each row execute function public.flow_link_touch();
create trigger flow_link_touch after update of status on public.jobwork_orders
  for each row when (old.status is distinct from new.status) execute function public.flow_link_touch();
create trigger flow_link_touch after insert or update on public.jobwork_entries
  for each row execute function public.flow_link_touch();

-- The steps that are linked today take their order's state now.
update public.flow_steps set updated_at = now() where po_id is not null or jobwork_order_id is not null;

-- ── 2 + 3 · Start needs the orders linked; Done needs every set ─────────────
create or replace function public.flow_pipeline_status_guard()
returns trigger language plpgsql set search_path = public as $$
declare v_open text; v_kind text; v_done numeric; v_plan numeric;
begin
  if new.status = 'running' and old.status is distinct from 'running' then
    select string_agg(coalesce(nullif(btrim(s.title), ''), case s.kind when 'po' then 'Purchase order' else 'Job work' end), ', ' order by s.x, s.y)
      into v_open
      from flow_steps s
     where s.pipeline_id = new.id
       and ((s.kind = 'po' and s.po_id is null) or (s.kind = 'jobwork' and s.jobwork_order_id is null));
    if v_open is not null then
      raise exception 'The pipeline cannot start yet — no order is linked on: %. Open the step and link its purchase order or job work.', v_open
        using errcode = '23514';
    end if;
  end if;
  if new.status = 'done' and old.status is distinct from 'done' then
    select k.kind into v_kind
      from (values ('stock', 1), ('qc', 2)) as k(kind, ord)
     where exists (select 1 from flow_steps s where s.pipeline_id = new.id and s.kind = k.kind)
     order by k.ord limit 1;
    if v_kind is not null then
      select coalesce(sum(s.qty_done), 0), sum(s.qty_planned) into v_done, v_plan
        from flow_steps s where s.pipeline_id = new.id and s.kind = v_kind;
      v_plan := coalesce(new.pieces, v_plan);
      if v_plan is not null and v_plan > 0 and v_done < v_plan then
        raise exception 'The pipeline cannot be marked done yet — % of % sets %. Finish the rest, or lower the planned pieces if some sets will not be made.',
          trim_scale(v_done), trim_scale(v_plan), case v_kind when 'stock' then 'are in ready stock' else 'have passed QC' end
          using errcode = '23514';
      end if;
    end if;
  end if;
  return new;
end $$;
revoke all on function public.flow_pipeline_status_guard() from public, anon, authenticated;
create trigger flow_pipeline_status_guard before update of status on public.flow_pipelines
  for each row execute function public.flow_pipeline_status_guard();

-- ── 4 · QC on the pipeline screen: not more than the tailor was given ───────
-- The same rule as the floor's (flow_floor_qc): the pieces land on the giver's
-- card of that size, else on his card without a size; a card with a number is
-- the limit. His cards for that piece count, else his whole-set cards.
create or replace function public.flow_qc_receipts_card_limit()
returns trigger language plpgsql set search_path = public as $$
declare
  v_name text := lower(btrim(coalesce(new.giver, '')));
  v_comp text := upper(btrim(new.component));
  v_size text := upper(btrim(coalesce(new.size, '')));
  v_use text; v_sz text; v_planned numeric; v_sizes text; v_got numeric;
begin
  if v_name = '' then return null; end if;
  -- two receipts for one card at the same moment are checked one after the other
  perform 1 from flow_steps s where s.pipeline_id = new.pipeline_id and s.kind = 'stitching' for update;
  select case when bool_or(upper(btrim(coalesce(el->>'component', ''))) = v_comp) then v_comp else '' end into v_use
    from flow_steps s cross join lateral jsonb_array_elements(s.people) el
   where s.pipeline_id = new.pipeline_id and s.kind = 'stitching'
     and lower(btrim(coalesce(el->>'name', ''))) = v_name;
  if v_use is null then return null; end if;   -- no card on this pipeline: a job worker, the store

  select (array_agg(k.sz order by (k.sz = v_size) desc) filter (where k.sz in (v_size, '')))[1],
         (array_agg(k.planned order by (k.sz = v_size) desc) filter (where k.sz in (v_size, '')))[1],
         string_agg(nullif(k.sz, ''), ', ' order by k.sz)
    into v_sz, v_planned, v_sizes
    from (
      select c.sz, sum(c.planned) as planned   -- null only when no card of that size has a number
        from (
          select upper(btrim(coalesce(el->>'component', ''))) as comp, upper(btrim(coalesce(el->>'size', ''))) as sz,
                 nullif(el->>'planned', '')::numeric as planned
            from flow_steps s cross join lateral jsonb_array_elements(s.people) el
           where s.pipeline_id = new.pipeline_id and s.kind = 'stitching'
             and lower(btrim(coalesce(el->>'name', ''))) = v_name
        ) c
       where c.comp = v_use
       group by c.sz
    ) k;
  if v_sizes is null and v_sz is null then return null; end if;   -- whole-set cards only, and none for him: not limited
  if v_sz is null then
    if v_size = '' then
      raise exception 'QC cannot take % without a size from % — % was given it by size (%). Enter the pieces under their sizes.',
        v_comp, btrim(new.giver), btrim(new.giver), v_sizes using errcode = '23514';
    end if;
    raise exception 'QC cannot take % in size % from % — % was given it only in %. Enter the pieces under those sizes, or add a card for % on the Stitching step first.',
      v_comp, v_size, btrim(new.giver), btrim(new.giver), v_sizes, v_size using errcode = '23514';
  end if;
  if v_planned is null then return null; end if;
  v_got := public.flow_card_received(new.pipeline_id, new.giver, new.component, v_sz);
  if v_got > v_planned then
    raise exception 'QC cannot take more than the tailor was given — % was given % %, and this would make %. Enter fewer, or raise the number on the tailor''s card first.',
      btrim(new.giver), trim_scale(v_planned), v_comp || case when v_sz <> '' then ' in size ' || v_sz else '' end, trim_scale(v_got)
      using errcode = '23514';
  end if;
  return null;
end $$;
revoke all on function public.flow_qc_receipts_card_limit() from public, anon, authenticated;
create trigger flow_qc_receipts_card_limit after insert on public.flow_qc_receipts
  for each row when (new.person_id is null) execute function public.flow_qc_receipts_card_limit();

-- ── 5 · One due date: the pipeline's ────────────────────────────────────────
-- Owner, 9 Dec 2026: "there should be one DUE DATE for whole pipeline and not
-- for every single step". The step panel no longer has the box and linking an
-- order no longer copies the order's date onto the step. The floor's order and
-- every screen already fall back to the pipeline's date when a step has none,
-- so the dates that were typed on steps are emptied here.
update public.flow_steps set due_date = null where due_date is not null;
comment on column public.flow_steps.due_date is
  'Not used since 9 Dec 2026: a pipeline has one due date (flow_pipelines.due_date). Kept empty.';
