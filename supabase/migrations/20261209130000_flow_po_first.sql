-- Flow — the purchase order comes first.
--
-- WHY (owner, 9 Dec 2026, with a screenshot of a pipeline whose "Fusing" step
-- was marked Done while its Fabric PO was still In progress):
--   1. "Until PO stays in progress no other steps can be marked as done."
--   2. "Also blank canvas or any other canvas should always start with PO.
--      This the must condition."
--
-- HOW
--   1. Trigger flow_step_po_first on flow_steps (runs after
--      flow_step_link_guard). While a purchase order step of the pipeline is
--      not Done, no other step becomes Done:
--        - marked by hand (the status alone is saved) — refused, with the
--          open purchase order named;
--        - finished by a count or an order (floor entries, cards, a typed
--          Done, a closed job work) — the count is kept and the step waits
--          as In progress. A floor entry is never refused for this.
--      Trigger flow_step_po_done: when the pipeline's last open purchase
--      order step turns Done, every waiting step whose count (or job work
--      order) was already complete turns Done by itself.
--      A step that was Done before is left alone when it is saved again.
--      flow_floor_stitch_jobs() and flow_floor_cut_queue() (migration
--      20261208220000) leave such a waiting step out, so a finished job
--      still leaves the worker's phone.
--   2. flow_create(): a pipeline made from a blank canvas, or from a template
--      with no purchase order step, gets a "Fabric PO" step first.
--      flow_pipeline_status_guard(): a pipeline with no purchase order step
--      cannot be started.
--      Trigger flow_edge_po_first on flow_edges: no other step can be joined
--      before a purchase order step.
--   3. Steps that are Done today while their pipeline's purchase order is
--      still open go back to In progress (open pipelines only).
-- Not here: refusing to take the only purchase order step off a canvas. The
-- screen refuses it; the database rule for it is listed in TASK.md.
--
-- Functions and triggers only; no table or column changes.

-- ── 1 · No step is Done before the purchase order ───────────────────────────
create or replace function public.flow_step_po_first()
returns trigger language plpgsql set search_path = public as $$
declare v_open text;
begin
  if new.kind = 'po' or new.status is distinct from 'done' then return new; end if;
  if tg_op = 'UPDATE' then
    if old.status = 'done' then return new; end if;
  end if;
  select string_agg(coalesce(nullif(btrim(o.title), ''), 'Purchase order'), ', ' order by o.x, o.y) into v_open
    from flow_steps o
   where o.pipeline_id = new.pipeline_id and o.kind = 'po' and o.status <> 'done' and o.id <> new.id;
  if v_open is null then return new; end if;
  -- A count or an order says it is finished: keep the count, wait as In progress.
  if tg_op = 'INSERT' or pg_trigger_depth() > 1 or (new.kind = 'jobwork' and new.jobwork_order_id is not null) then
    new.status := 'active';
    return new;
  end if;
  if new.qty_done is distinct from old.qty_done or new.people is distinct from old.people then
    new.status := 'active';
    return new;
  end if;
  raise exception 'This step cannot be marked done yet — the purchase order is still in progress (%). It can be marked done once the order is received.', v_open
    using errcode = '23514';
end $$;
revoke all on function public.flow_step_po_first() from public, anon, authenticated;
create or replace trigger flow_step_po_first before insert or update on public.flow_steps
  for each row execute function public.flow_step_po_first();

create or replace function public.flow_step_po_done()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from flow_steps o where o.pipeline_id = new.pipeline_id and o.kind = 'po' and o.status <> 'done') then
    return null;
  end if;
  -- A linked job work step is saved again so that it takes its order's status; the others turn Done on their count.
  update flow_steps s set
    status = case when s.kind = 'jobwork' and s.jobwork_order_id is not null then s.status else 'done' end,
    updated_at = now()
   where s.pipeline_id = new.pipeline_id and s.kind <> 'po' and s.status = 'active'
     and ((s.kind = 'jobwork' and s.jobwork_order_id is not null)
          or (s.qty_planned is not null and s.qty_planned > 0 and s.qty_done >= s.qty_planned));
  return null;
exception when others then
  -- Receiving a purchase order must never fail because of Flow.
  raise warning 'flow_step_po_done: %', sqlerrm;
  return null;
end $$;
revoke all on function public.flow_step_po_done() from public, anon, authenticated;
-- On any save, not "update of status": a linked step's status is set by flow_step_link_guard, not by the statement.
create or replace trigger flow_step_po_done after update on public.flow_steps
  for each row when (new.kind = 'po' and new.status = 'done' and old.status is distinct from 'done')
  execute function public.flow_step_po_done();

-- A waiting step keeps the status In progress, and the floor's two work lists leave out a step that is Done. So that
-- a finished job still leaves the cutting master's and the tailor's phone, both lists also leave out a step whose
-- count is complete while a purchase order is open. With no purchase order open they answer exactly as before.
create or replace function public.flow_floor_stitch_jobs()
returns table (pipeline_id uuid, step_id uuid, who text, who_key text, component text, planned numeric, done numeric, ready boolean, seq int)
language sql stable set search_path = public as $$
  with cards as (
    select p.id as pipeline_id, p.flow_number, p.work_rank, p.cut_started_at, coalesce(s.due_date, p.due_date) as due, s.id as step_id,
           btrim(c->>'name') as who, lower(btrim(c->>'name')) as who_key,
           upper(btrim(coalesce(c->>'component', ''))) as component,
           nullif(c->>'planned', '')::numeric as planned,
           coalesce(nullif(c->>'done', '')::numeric, 0) as done,
           not exists (select 1 from flow_edges e join flow_steps f on f.id = e.from_step
                        where e.to_step = s.id and f.status = 'planned') as ready
      from flow_pipelines p
      join flow_steps s on s.pipeline_id = p.id and s.kind = 'stitching' and s.status <> 'done'
      cross join lateral jsonb_array_elements(s.people) c
     where p.status = 'running' and btrim(coalesce(c->>'name', '')) <> ''
       -- A step whose count is complete and that only waits for the purchase order is finished for the floor.
       and not (s.qty_planned is not null and s.qty_planned > 0 and s.qty_done >= s.qty_planned
                and exists (select 1 from flow_steps o where o.pipeline_id = p.id and o.kind = 'po' and o.status <> 'done'))
  ), jobs as (
    select c.pipeline_id, c.step_id, min(c.who) as who, c.who_key, c.component,
           min(c.flow_number) as flow_number, min(c.work_rank) as work_rank, min(c.cut_started_at) as cut_started_at, min(c.due) as due,
           sum(c.planned) as planned,   -- null only when no card has a number
           sum(c.done) as done, bool_and(c.ready) as ready
      from cards c group by c.pipeline_id, c.step_id, c.who_key, c.component
  )
  select j.pipeline_id, j.step_id, j.who, j.who_key, j.component, j.planned, j.done, j.ready,
         row_number() over (partition by j.who_key
           order by (j.done > 0) desc, j.ready desc, j.cut_started_at nulls last, j.work_rank nulls last, j.due nulls last, j.flow_number, j.component)::int
    from jobs j where j.planned is null or j.done < j.planned
$$;

create or replace function public.flow_floor_cut_queue(p_name text)
returns table (pipeline_id uuid, step_id uuid, ready boolean, started boolean, seq int)
language sql stable set search_path = public as $$
  with jobs as (
    select p.id as pipeline_id, s.id as step_id, p.flow_number, p.work_rank, p.cut_started_at, coalesce(s.due_date, p.due_date) as due, s.x,
           (s.status = 'blocked') as stuck,
           (s.qty_done > 0 or exists (select 1 from flow_cut_entries e where e.step_id = s.id)) as started,
           not exists (select 1 from flow_edges e join flow_steps f on f.id = e.from_step
                        where e.to_step = s.id and f.status = 'planned') as ready
      from flow_pipelines p
      join flow_steps s on s.pipeline_id = p.id and s.kind = 'cutting' and s.status <> 'done'
     where p.status = 'running'
       -- A step whose count is complete and that only waits for the purchase order is finished for the floor.
       and not (s.qty_planned is not null and s.qty_planned > 0 and s.qty_done >= s.qty_planned
                and exists (select 1 from flow_steps o where o.pipeline_id = p.id and o.kind = 'po' and o.status <> 'done'))
       and ((jsonb_array_length(s.people) = 0
              and (btrim(coalesce(s.assignee, '')) = '' or lower(btrim(s.assignee)) = lower(btrim(coalesce(p_name, '')))))
            or exists (select 1 from jsonb_array_elements(s.people) c
                        where btrim(coalesce(c->>'name', '')) = ''
                           or lower(btrim(c->>'name')) = lower(btrim(coalesce(p_name, '')))))
       and not (
         exists (select 1 from jsonb_array_elements(s.people) c where nullif(c->>'planned', '') is not null)
         and not exists (
           select 1 from (
             select sum(nullif(c->>'planned', '')::numeric) as planned, sum(coalesce(nullif(c->>'done', '')::numeric, 0)) as done
               from jsonb_array_elements(s.people) c
              group by upper(btrim(coalesce(c->>'component', ''))), upper(btrim(coalesce(c->>'size', '')))) g
            where g.planned is not null and g.done < g.planned)
         and not exists (
           select 1 from jsonb_array_elements(s.people) c
            group by upper(btrim(coalesce(c->>'component', '')))
           having bool_and(nullif(c->>'planned', '') is null)))
  )
  select j.pipeline_id, j.step_id, j.ready, j.started,
         row_number() over (order by j.stuck, j.started desc, j.ready desc, j.cut_started_at nulls last, j.work_rank nulls last, j.due nulls last, j.flow_number, j.x)::int
    from jobs j
$$;

-- ── 2 · Every canvas starts with a purchase order ───────────────────────────
create or replace function public.flow_create(p jsonb, p_template uuid default null)
returns uuid language plpgsql security invoker set search_path = public as $$
declare
  v_id uuid; v_graph jsonb; v_s jsonb; v_e jsonb; v_map jsonb := '{}'::jsonb; v_step uuid; v_pieces int;
  v_cut jsonb := case when jsonb_typeof(p->'cut_cards') = 'array' then p->'cut_cards' else '[]'::jsonb end;
  v_stitch jsonb := case when jsonb_typeof(p->'stitch_cards') = 'array' then p->'stitch_cards' else '[]'::jsonb end;
  v_parts text[] := array(select upper(btrim(x)) from jsonb_array_elements_text(case when jsonb_typeof(p->'parts') = 'array' then p->'parts' else '[]'::jsonb end) x where btrim(x) <> '');
  v_people jsonb; v_x int; v_y int; v_po uuid;
begin
  if coalesce(btrim(p->>'title'), '') = '' then raise exception 'Give the pipeline a name' using errcode = '23514'; end if;
  v_pieces := nullif(p->>'pieces', '')::int;
  insert into flow_pipelines (title, sku, pieces, sizes, costing_product_id, due_date, notes)
  values (btrim(p->>'title'), nullif(upper(btrim(coalesce(p->>'sku', ''))), ''), v_pieces, nullif(btrim(coalesce(p->>'sizes', '')), ''),
          nullif(p->>'costing_product_id', '')::uuid, nullif(p->>'due_date', '')::date, nullif(btrim(coalesce(p->>'notes', '')), ''))
  returning id into v_id;
  if p_template is not null then
    select graph into v_graph from flow_templates where id = p_template;
    if v_graph is null then raise exception 'That template no longer exists'; end if;
    for v_s in select value from jsonb_array_elements(coalesce(v_graph->'steps', '[]'::jsonb)) loop
      v_people := case v_s->>'kind' when 'cutting' then v_cut when 'stitching' then v_stitch else '[]'::jsonb end;
      insert into flow_steps (pipeline_id, kind, title, assignee, unit, qty_planned, x, y, people, components)
      values (v_id, v_s->>'kind', coalesce(v_s->>'title', ''), nullif(v_s->>'assignee', ''), nullif(v_s->>'unit', ''),
              case when coalesce(v_s->>'unit', 'pcs') = 'pcs' then v_pieces end,
              coalesce((v_s->>'x')::int, 0), coalesce((v_s->>'y')::int, 0), v_people,
              case when v_s->>'kind' = 'qc' then v_parts else '{}'::text[] end)
      returning id into v_step;
      if jsonb_array_length(v_people) > 0 then perform public.flow_step_cards_apply(v_step, v_people); end if;
      v_map := v_map || jsonb_build_object(v_s->>'key', v_step);
    end loop;
    for v_e in select value from jsonb_array_elements(coalesce(v_graph->'edges', '[]'::jsonb)) loop
      if v_map ? (v_e->>'from') and v_map ? (v_e->>'to') then
        insert into flow_edges (pipeline_id, from_step, to_step, label)
        values (v_id, (v_map->>(v_e->>'from'))::uuid, (v_map->>(v_e->>'to'))::uuid, nullif(v_e->>'label', ''));
      end if;
    end loop;
  end if;
  -- Every pipeline starts with a purchase order. A blank canvas, or a template that has none, gets a "Fabric PO" step
  -- first: the other steps move one place to the right, and those that had nothing before them now start after it.
  if not exists (select 1 from flow_steps s where s.pipeline_id = v_id and s.kind = 'po') then
    select s.x, s.y into v_x, v_y from flow_steps s where s.pipeline_id = v_id order by s.x, s.y limit 1;
    update flow_steps s set x = s.x + 240 where s.pipeline_id = v_id;
    insert into flow_steps (pipeline_id, kind, title, unit, x, y)
    values (v_id, 'po', 'Fabric PO', 'm', coalesce(v_x, 20), coalesce(v_y, 40))
    returning id into v_po;
    insert into flow_edges (pipeline_id, from_step, to_step)
    select v_id, v_po, s.id from flow_steps s
     where s.pipeline_id = v_id and s.id <> v_po
       and not exists (select 1 from flow_edges e where e.to_step = s.id);
  end if;
  return v_id;
end $$;

create or replace function public.flow_pipeline_status_guard()
returns trigger language plpgsql set search_path = public as $$
declare v_open text; v_kind text; v_done numeric; v_plan numeric;
begin
  if new.status = 'running' and old.status is distinct from 'running' then
    if not exists (select 1 from flow_steps s where s.pipeline_id = new.id and s.kind = 'po') then
      raise exception 'The pipeline cannot start yet — it has no purchase order step. Every pipeline starts with a purchase order: add one from Buy and link its order.'
        using errcode = '23514';
    end if;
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

create or replace function public.flow_edge_po_first()
returns trigger language plpgsql set search_path = public as $$
begin
  if exists (select 1 from flow_steps t where t.id = new.to_step and t.kind = 'po')
     and not exists (select 1 from flow_steps f where f.id = new.from_step and f.kind = 'po') then
    raise exception 'A purchase order is where a pipeline starts — no other step can be joined before it.'
      using errcode = '23514';
  end if;
  return new;
end $$;
revoke all on function public.flow_edge_po_first() from public, anon, authenticated;
create or replace trigger flow_edge_po_first before insert or update of from_step, to_step on public.flow_edges
  for each row execute function public.flow_edge_po_first();

-- ── 3 · Today's steps that are Done before their purchase order ─────────────
update public.flow_steps s set status = 'active', updated_at = now()
 where s.kind <> 'po' and s.status = 'done'
   and exists (select 1 from public.flow_pipelines p where p.id = s.pipeline_id and p.status in ('planning', 'running'))
   and exists (select 1 from public.flow_steps o where o.pipeline_id = s.pipeline_id and o.kind = 'po' and o.status <> 'done');
