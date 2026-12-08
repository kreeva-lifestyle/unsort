-- Flow — once cutting starts, a pipeline keeps its place in the order.
--
-- WHY: owner, 8 Dec 2026: "Once cutting start admin can't change order of that
-- pipeline." Until now the floor's order was, for every running pipeline,
-- admin's Work order, then the due date, then the pipeline number. Moving a
-- pipeline in Floor setup → Work order, or changing a due date, could
-- therefore change the job a tailor was already on (point 11 on the pending
-- list): the job on his screen got locked and another took its place.
--
-- HOW
--   flow_pipelines.cut_started_at
--     When the pipeline's cutting started: the first moment one of its
--     cutting steps is Active or Done, or has pieces cut. A trigger on
--     flow_steps keeps it; no client can write it (a second trigger puts the
--     kept value back). It goes back to empty only when every cutting step
--     of the pipeline is Planned again with nothing cut (its cut entries were
--     taken back): cutting has then not started. Marking a step Stuck changes
--     nothing either way.
--   The floor's order (the cutting queue and each tailor's jobs)
--     Pipelines whose cutting has started come first, in the order their
--     cutting started. Admin's Work order, due dates and pipeline numbers
--     order only the pipelines whose cutting has not started. What was there
--     before stays in front of all of it: a cutting step the master has
--     begun, and a job a tailor has already given pieces from.
--   flow_set_work_order()
--     Leaves started pipelines out: they have no place in admin's list any
--     more, and the others are numbered 1, 2, 3 … in the order given.
--
-- A pipeline with no cutting step is never "started" in this sense: admin
-- keeps ordering it, behind the ones that are.

-- ── 1. When cutting started ─────────────────────────────────────────────────
alter table public.flow_pipelines add column cut_started_at timestamptz;
comment on column public.flow_pipelines.cut_started_at is
  'When cutting started on this pipeline (a cutting step became Active or Done, or got pieces cut). From then on its place in the floor''s order is fixed. Kept by trigger flow_cut_started on flow_steps; clients cannot write it.';
create index flow_pipelines_cut_started_idx on public.flow_pipelines (cut_started_at) where cut_started_at is not null;

-- Pipelines that are already past that point: the first cut entry, else when
-- the step was last touched.
update public.flow_pipelines p set cut_started_at = x.started
  from (select s.pipeline_id,
               min(coalesce((select min(c.created_at) from public.flow_cut_entries c where c.step_id = s.id), s.updated_at)) as started
          from public.flow_steps s
         where s.kind = 'cutting' and (s.qty_done > 0 or s.status in ('active', 'done'))
         group by s.pipeline_id) x
 where p.id = x.pipeline_id and p.cut_started_at is null;

create or replace function public.flow_cut_started_sync()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.kind = 'cutting' and (new.qty_done > 0 or new.status in ('active', 'done')) then
    update flow_pipelines set cut_started_at = clock_timestamp() where id = new.pipeline_id and cut_started_at is null;
  elsif tg_op = 'UPDATE' and old.kind = 'cutting'
        and not exists (select 1 from flow_steps s
                         where s.pipeline_id = new.pipeline_id and s.kind = 'cutting'
                           and (s.qty_done > 0 or s.status <> 'planned')) then
    update flow_pipelines set cut_started_at = null where id = new.pipeline_id and cut_started_at is not null;
  end if;
  return null;
end $$;
revoke all on function public.flow_cut_started_sync() from public, anon, authenticated;
create trigger flow_cut_started after insert or update of kind, status, qty_done on public.flow_steps
  for each row execute function public.flow_cut_started_sync();

-- Only the trigger above writes the column: it runs one level deeper than a
-- statement sent by a client or by a function, which is how the two are told
-- apart here.
create or replace function public.flow_cut_started_guard()
returns trigger language plpgsql set search_path = public as $$
begin
  if pg_trigger_depth() < 2 then
    if tg_op = 'UPDATE' then new.cut_started_at := old.cut_started_at; else new.cut_started_at := null; end if;
  end if;
  return new;
end $$;
revoke all on function public.flow_cut_started_guard() from public, anon, authenticated;
create trigger flow_cut_started_guard before insert or update of cut_started_at on public.flow_pipelines
  for each row execute function public.flow_cut_started_guard();

-- ── 2. Tailors' jobs: started pipelines first, in the order cutting started ─
-- As before (migration 20261208190000) but for the order: cut_started_at now
-- comes before admin's Work order.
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
revoke all on function public.flow_floor_stitch_jobs() from public, anon, authenticated;

-- ── 3. The cutting queue: the same rule ─────────────────────────────────────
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
revoke all on function public.flow_floor_cut_queue(text) from public, anon, authenticated;

-- ── 4. Admin's Work order: only pipelines whose cutting has not started ─────
-- p_ids: the pipelines, first = done first. A pipeline that is not in the list
-- loses its place (it then follows by due date); so does one whose cutting has
-- started, in the list or not. An empty list clears the order.
create or replace function public.flow_set_work_order(p_ids uuid[])
returns void language plpgsql security invoker set search_path = public as $$
begin
  if not (select public.app_is_staff()) then
    raise exception 'Only staff can set the work order' using errcode = '42501';
  end if;
  update flow_pipelines p set work_rank = null
   where p.work_rank is not null
     and (p.cut_started_at is not null or not (p.id = any (coalesce(p_ids, '{}'::uuid[]))));
  update flow_pipelines p set work_rank = t.ord::int
    from (select x.id, row_number() over (order by x.ord) as ord
            from unnest(coalesce(p_ids, '{}'::uuid[])) with ordinality as x(id, ord)
            join flow_pipelines q on q.id = x.id and q.cut_started_at is null) t
   where p.id = t.id and p.work_rank is distinct from t.ord::int;
end $$;
revoke all on function public.flow_set_work_order(uuid[]) from public, anon;
grant execute on function public.flow_set_work_order(uuid[]) to authenticated;
