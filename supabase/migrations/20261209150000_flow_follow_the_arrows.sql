-- Flow — steps follow the arrows, and Stuck clears by itself.
--
-- WHY (owner, 9 Dec 2026, choosing two of the suggestions on smarter status
-- changes: "Perform task: 3,7"):
--   3. "Stuck clears by itself. Today someone changes it back by hand. It
--      could clear when the next entry is made on that step."
--   7. "Follow the arrows. A step waits only for the steps joined before it,
--      and its count can never be higher than the step before, such as
--      stitching more than was cut."
--
-- HOW
--   Before = joined before. flow_steps_before(step) gives the steps whose
--   arrow leads into a step. An arrow that only loops back (QC back to
--   Stitching for rework, a step joined to itself) is not "before": it is
--   told apart by walking the canvas from where the pipeline starts (the
--   purchase order steps and the steps nothing leads into), whichever way
--   the steps are laid out. flow_step_waits(step) names the ones that are
--   not Done; a step with nothing joined before it still waits for every
--   purchase order of the pipeline, so "the purchase order comes first"
--   (migration 20261209130000) holds as before.
--
--   7a. flow_step_po_first (the trigger keeps its name) now holds a step
--       back for what flow_step_waits names, not for every purchase order:
--       marked Done by hand it is refused; finished by a count or an order
--       it waits as In progress. flow_steps_settle(pipeline) turns the
--       waiting steps Done once nothing holds them, one after the other
--       along the arrows; flow_step_po_done calls it whenever any step
--       turns Done. flow_settle(pipeline) is the same for the screen, after
--       a connection or a step is taken off the canvas (staff only).
--       The floor's two work lists use the same test.
--   7b. A count never overtakes what came before it:
--       - flow_cut_count(pipeline, piece, size): how many of a piece are cut,
--         from the Cutting cards (or the number on the Cutting step when it
--         has no cards). Null when the pipeline does not count the cutting
--         of that piece: no Cutting step, one finished by hand with no
--         number, or the piece is not cut here (it comes from the store or
--         a job worker).
--       - flow_qc_receipts_cut_limit: QC cannot take from the pipeline's
--         tailors more of a piece than is cut (by size too, when the
--         cutting is entered size by size).
--       - flow_step_count_guard, for numbers typed in the office: tailor
--         cards cannot say more of a piece is done than is cut; a Done
--         number typed on a step counted in pieces (cutting, stitching, QC,
--         packing, ready stock) cannot be higher than the Done of such a
--         step joined before it. Only a number that goes up is checked.
--       Counts that come from the floor's own entries keep their existing
--       limits (QC against the tailor's card, ready stock against QC).
--   3.  flow_entry_unstick, after a cut entry, a QC receipt or a ready-stock
--       lot: a step marked Stuck goes back to In progress when work is
--       entered on it again. A tailor's or cutting master's own report is
--       cleared by his own work (a cut he made, pieces he handed in), not by
--       someone else's; a step the office marked is cleared by any entry.
--
-- The three trigger functions that ask the helpers run as their owner
-- (security definer): the helpers stay closed to the API. They only read.
-- Functions and triggers only; no table or column changes.

-- ── Before = joined before ──────────────────────────────────────────────────
create or replace function public.flow_steps_before(p_step uuid)
returns table (id uuid, kind text, title text, status text, qty_done numeric, unit text, x int, y int)
language sql stable set search_path = public as $$
  with recursive me as (select s.id, s.pipeline_id from flow_steps s where s.id = p_step),
  e as (select g.from_step as f, g.to_step as t from flow_edges g join me on g.pipeline_id = me.pipeline_id where g.from_step <> g.to_step),
  roots as (   -- where a pipeline starts: its purchase order steps, and the steps nothing leads into
    select s.id from flow_steps s join me on s.pipeline_id = me.pipeline_id
     where s.kind = 'po' or not exists (select 1 from e where e.t = s.id)
  ), walk(node, path) as (
    select r.id, array[r.id] from roots r
    union all
    select e.t, w.path || e.t from walk w join e on e.f = w.node
     where e.t <> all (w.path) and array_length(w.path, 1) < 40
  )
  select s.id, s.kind, s.title, s.status, s.qty_done, s.unit, s.x, s.y
    from me join e on e.t = me.id join flow_steps s on s.id = e.f
   where exists (select 1 from walk w where w.node = e.f)                               -- reached from the start
     and not exists (select 1 from walk w where w.node = e.f and me.id = any (w.path))   -- and not a loop back to this step
$$;
revoke all on function public.flow_steps_before(uuid) from public, anon, authenticated;

create or replace function public.flow_step_waits(p_step uuid)
returns text language sql stable set search_path = public as $$
  with me as (select s.id, s.pipeline_id from flow_steps s where s.id = p_step and s.kind <> 'po'),
  b as (select f.* from me cross join lateral public.flow_steps_before(me.id) f)
  select string_agg(w.name, ', ' order by w.x, w.y) from (
    select coalesce(nullif(btrim(b.title), ''), case b.kind when 'po' then 'Purchase order' when 'jobwork' then 'Job work' when 'cutting' then 'Cutting'
             when 'stitching' then 'Stitching' when 'qc' then 'QC & finish' when 'packing' then 'Packing' when 'stock' then 'Ready stock' else 'Other step' end) as name, b.x, b.y
      from b where b.status <> 'done'
    union all
    -- nothing is joined before it: the purchase order still comes first
    select coalesce(nullif(btrim(o.title), ''), 'Purchase order'), o.x, o.y
      from me join flow_steps o on o.pipeline_id = me.pipeline_id and o.kind = 'po' and o.status <> 'done'
     where not exists (select 1 from b)
  ) w
$$;
revoke all on function public.flow_step_waits(uuid) from public, anon, authenticated;

-- ── 7a · A step waits for the steps joined before it ────────────────────────
create or replace function public.flow_step_po_first()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_wait text;
begin
  if new.kind = 'po' or new.status is distinct from 'done' then return new; end if;
  if tg_op = 'UPDATE' then
    if old.status = 'done' then return new; end if;
    v_wait := public.flow_step_waits(new.id);
  else
    -- a new step has nothing joined before it yet: the purchase order comes first
    select string_agg(coalesce(nullif(btrim(o.title), ''), 'Purchase order'), ', ' order by o.x, o.y) into v_wait
      from flow_steps o where o.pipeline_id = new.pipeline_id and o.kind = 'po' and o.status <> 'done';
  end if;
  if v_wait is null then return new; end if;
  -- A count or an order says it is finished: keep the count, wait as In progress.
  if tg_op = 'INSERT' or pg_trigger_depth() > 1 or (new.kind = 'jobwork' and new.jobwork_order_id is not null) then
    new.status := 'active';
    return new;
  end if;
  if new.qty_done is distinct from old.qty_done or new.people is distinct from old.people then
    new.status := 'active';
    return new;
  end if;
  raise exception 'This step cannot be marked done yet — it comes after steps that are not finished (%). It can be marked done once they are.', v_wait
    using errcode = '23514';
end $$;

create or replace function public.flow_steps_settle(p_pipeline uuid)
returns int language plpgsql security definer set search_path = public as $$
declare v_n int; v_all int := 0; v_round int := 0;
begin
  if current_setting('flow.settling', true) = 'on' then return 0; end if;   -- already at it, further up
  perform set_config('flow.settling', 'on', true);
  begin
    loop
      update flow_steps s set status = 'done', updated_at = now()
       where s.pipeline_id = p_pipeline and s.kind <> 'po' and s.status = 'active'
         and case when s.kind = 'jobwork' and s.jobwork_order_id is not null
                  then (select st.status from public.flow_link_state(null, s.jobwork_order_id) st) = 'done'
                  else s.qty_planned is not null and s.qty_planned > 0 and s.qty_done >= s.qty_planned end
         and public.flow_step_waits(s.id) is null;
      get diagnostics v_n = row_count;
      v_all := v_all + v_n; v_round := v_round + 1;
      exit when v_n = 0 or v_round > 50;
    end loop;
  exception when others then
    perform set_config('flow.settling', 'off', true);
    raise;
  end;
  perform set_config('flow.settling', 'off', true);
  return v_all;
end $$;
revoke all on function public.flow_steps_settle(uuid) from public, anon, authenticated;

create or replace function public.flow_settle(p_pipeline uuid)
returns int language plpgsql security definer set search_path = public as $$
begin
  if not public.app_is_staff() then raise exception 'Only staff can change a pipeline' using errcode = '42501'; end if;
  return public.flow_steps_settle(p_pipeline);
end $$;
revoke all on function public.flow_settle(uuid) from public, anon;
grant execute on function public.flow_settle(uuid) to authenticated;

create or replace function public.flow_step_po_done()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.flow_steps_settle(new.pipeline_id);
  return null;
exception when others then
  -- Receiving an order or saving an entry must never fail because of this.
  raise warning 'flow_step_po_done: %', sqlerrm;
  return null;
end $$;
-- On any save, not "update of status": a linked step's status is set by flow_step_link_guard, not by the statement.
create or replace trigger flow_step_po_done after update on public.flow_steps
  for each row when (new.status = 'done' and old.status is distinct from 'done')
  execute function public.flow_step_po_done();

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
       -- A step whose count is complete and that only waits for the steps before it is finished for the floor.
       and not (s.qty_planned is not null and s.qty_planned > 0 and s.qty_done >= s.qty_planned
                and public.flow_step_waits(s.id) is not null)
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
       -- A step whose count is complete and that only waits for the steps before it is finished for the floor.
       and not (s.qty_planned is not null and s.qty_planned > 0 and s.qty_done >= s.qty_planned
                and public.flow_step_waits(s.id) is not null)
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

-- ── 7b · A count never overtakes what came before it ────────────────────────
create or replace function public.flow_cut_count(p_pipeline uuid, p_piece text, p_size text)
returns numeric language plpgsql stable set search_path = public as $$
declare
  v_piece text := upper(btrim(coalesce(p_piece, ''))); v_size text := upper(btrim(coalesce(p_size, '')));
  v_named boolean; v_has boolean; v_cards boolean; v_all_sized boolean; v_cut numeric; v_cut_size numeric;
begin
  -- A pipeline counts its cutting when a Cutting step is open, has a number, or has cards.
  if not exists (select 1 from flow_steps s where s.pipeline_id = p_pipeline and s.kind = 'cutting'
                  and (s.status <> 'done' or s.qty_done > 0 or jsonb_array_length(s.people) > 0)) then return null; end if;
  select count(*) filter (where k.comp <> '') > 0, count(*) filter (where k.comp = v_piece and k.comp <> '') > 0, count(*) > 0,
         count(*) filter (where k.comp in (v_piece, '') and k.sz = '') = 0,
         coalesce(sum(k.done) filter (where k.comp in (v_piece, '')), 0),
         coalesce(sum(k.done) filter (where k.comp in (v_piece, '') and k.sz = v_size), 0)
    into v_named, v_has, v_cards, v_all_sized, v_cut, v_cut_size
    from (select upper(btrim(coalesce(c->>'component', ''))) as comp, upper(btrim(coalesce(c->>'size', ''))) as sz,
                 coalesce(nullif(c->>'done', '')::numeric, 0) as done
            from flow_steps s cross join lateral jsonb_array_elements(s.people) c
           where s.pipeline_id = p_pipeline and s.kind = 'cutting') k;
  -- No cards, or whole sets asked of a cutting entered piece by piece: the sets on the Cutting step (not by size).
  if not v_cards or (v_piece = '' and v_named) then
    if v_size <> '' then return null; end if;
    return (select coalesce(sum(s.qty_done), 0) from flow_steps s where s.pipeline_id = p_pipeline and s.kind = 'cutting');
  end if;
  if v_named and not v_has then return null; end if;   -- cut piece by piece, and this piece is not cut here
  if v_size = '' then return v_cut; end if;
  if not v_all_sized then return null; end if;          -- not cut size by size: only the total holds
  return v_cut_size;
end $$;
revoke all on function public.flow_cut_count(uuid, text, text) from public, anon, authenticated;

create or replace function public.flow_step_count_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare v record;
begin
  -- Counts that come from the floor's own entries (cuts, QC receipts, ready-stock lots) have their own limits.
  if pg_trigger_depth() > 1 then return new; end if;
  -- Tailor cards typed in the office: no more of a piece done than is cut. Only a number that went up is checked.
  if new.kind = 'stitching' and new.people is distinct from old.people and jsonb_array_length(new.people) > 0 then
    select n.comp, coalesce(n.sz, '') as sz, n.t, public.flow_cut_count(new.pipeline_id, n.comp, n.sz) as cut into v
      from (select upper(btrim(coalesce(c->>'component', ''))) as comp, upper(btrim(coalesce(c->>'size', ''))) as sz,
                   sum(coalesce(nullif(c->>'done', '')::numeric, 0)) as t
              from jsonb_array_elements(new.people) c
             group by grouping sets ((upper(btrim(coalesce(c->>'component', '')))),
                                     (upper(btrim(coalesce(c->>'component', ''))), upper(btrim(coalesce(c->>'size', '')))))) n
      left join (select upper(btrim(coalesce(c->>'component', ''))) as comp, upper(btrim(coalesce(c->>'size', ''))) as sz,
                        sum(coalesce(nullif(c->>'done', '')::numeric, 0)) as t
                   from jsonb_array_elements(old.people) c
                  group by grouping sets ((upper(btrim(coalesce(c->>'component', '')))),
                                          (upper(btrim(coalesce(c->>'component', ''))), upper(btrim(coalesce(c->>'size', '')))))) o
        on o.comp = n.comp and o.sz is not distinct from n.sz
     where n.t > coalesce(o.t, 0) and n.t > public.flow_cut_count(new.pipeline_id, n.comp, n.sz)
     order by (n.sz is null) desc, n.comp, n.sz limit 1;
    if found then
      raise exception 'The cards cannot say more is done than was cut — % % cut so far, and the cards say %. Enter the cutting first, or a smaller number.',
        trim_scale(v.cut), case when v.comp = '' then 'sets' else v.comp end || case when v.sz <> '' then ' in size ' || v.sz else '' end, trim_scale(v.t)
        using errcode = '23514';
    end if;
    return new;
  end if;
  -- A Done number typed on the step itself: not higher than a counted step joined before it.
  if new.qty_done is null or new.qty_done <= coalesce(old.qty_done, 0) or new.people is distinct from old.people
     or new.kind not in ('cutting', 'stitching', 'qc', 'packing', 'stock') then return new; end if;
  select coalesce(nullif(btrim(b.title), ''), initcap(b.kind)) as name, b.qty_done into v
    from public.flow_steps_before(new.id) b
   where b.kind in ('cutting', 'stitching', 'qc', 'packing', 'stock')
     and (b.qty_done > 0 or b.status <> 'done')   -- a step finished by hand with no count is not counted
     and lower(coalesce(nullif(btrim(b.unit), ''), 'pcs')) = lower(coalesce(nullif(btrim(new.unit), ''), 'pcs'))
   order by b.qty_done limit 1;
  if found and new.qty_done > v.qty_done then
    raise exception 'This step cannot have more done than the step before it — % has % done. Enter that count first, or a smaller number here.', v.name, trim_scale(v.qty_done)
      using errcode = '23514';
  end if;
  return new;
end $$;
revoke all on function public.flow_step_count_guard() from public, anon, authenticated;
create or replace trigger flow_step_count_guard before update of qty_done, people on public.flow_steps
  for each row execute function public.flow_step_count_guard();

create or replace function public.flow_qc_receipts_cut_limit()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_name text := lower(btrim(coalesce(new.giver, '')));
  v_piece text := upper(btrim(new.component));
  v_size text := upper(btrim(coalesce(new.size, '')));
  v_cut numeric; v_cut_size numeric; v_got numeric; v_typed numeric; v_got_size numeric; v_typed_size numeric;
begin
  if v_name = '' then return null; end if;
  -- Only pieces handed in by this pipeline's tailors (a job worker and the store are not held to the cutting).
  if not exists (select 1 from flow_steps s cross join lateral jsonb_array_elements(s.people) c
                  where s.pipeline_id = new.pipeline_id and s.kind = 'stitching'
                    and lower(btrim(coalesce(c->>'name', ''))) = v_name) then return null; end if;
  -- two saves at the same moment are checked one after the other
  perform 1 from flow_steps s where s.pipeline_id = new.pipeline_id and s.kind = 'cutting' for update;
  v_cut := public.flow_cut_count(new.pipeline_id, v_piece, null);
  if v_cut is null then return null; end if;
  if v_size <> '' then v_cut_size := public.flow_cut_count(new.pipeline_id, v_piece, v_size); end if;
  -- what the tailors have handed in of this piece, this save included (its rows share one moment)
  select coalesce(sum(r.qty), 0), coalesce(sum(r.qty) filter (where r.created_at = new.created_at), 0),
         coalesce(sum(r.qty) filter (where upper(btrim(coalesce(r.size, ''))) = v_size), 0),
         coalesce(sum(r.qty) filter (where upper(btrim(coalesce(r.size, ''))) = v_size and r.created_at = new.created_at), 0)
    into v_got, v_typed, v_got_size, v_typed_size
    from flow_qc_receipts r
   where r.pipeline_id = new.pipeline_id and upper(btrim(r.component)) = v_piece
     and exists (select 1 from flow_steps s cross join lateral jsonb_array_elements(s.people) c
                  where s.pipeline_id = new.pipeline_id and s.kind = 'stitching'
                    and lower(btrim(coalesce(c->>'name', ''))) = lower(btrim(coalesce(r.giver, ''))));
  if v_cut_size is not null and v_got_size > v_cut_size then
    if new.person_id is not null then
      raise exception 'floor:over_cut' using errcode = '23514',
        detail = jsonb_build_object('piece', v_piece, 'size', v_size, 'cut', v_cut_size, 'got', v_got_size - v_typed_size, 'typed', v_typed_size)::text;
    end if;
    raise exception 'QC cannot take % % in size % from the tailors — only % are cut so far and % are already received. Enter the cutting first, or a smaller number.',
      trim_scale(v_typed_size), v_piece, v_size, trim_scale(v_cut_size), trim_scale(v_got_size - v_typed_size) using errcode = '23514';
  end if;
  if v_got > v_cut then
    if new.person_id is not null then
      raise exception 'floor:over_cut' using errcode = '23514',
        detail = jsonb_build_object('piece', v_piece, 'size', '', 'cut', v_cut, 'got', v_got - v_typed, 'typed', v_typed)::text;
    end if;
    raise exception 'QC cannot take % % from the tailors — only % are cut so far and % are already received. Enter the cutting first, or a smaller number.',
      trim_scale(v_typed), v_piece, trim_scale(v_cut), trim_scale(v_got - v_typed) using errcode = '23514';
  end if;
  return null;
end $$;
revoke all on function public.flow_qc_receipts_cut_limit() from public, anon, authenticated;
create or replace trigger flow_qc_receipts_cut_limit after insert on public.flow_qc_receipts
  for each row execute function public.flow_qc_receipts_cut_limit();

-- ── 3 · Stuck clears by itself ──────────────────────────────────────────────
-- Fires after the tables' own count triggers (by name), so a step whose count
-- just became complete is already Done and is left alone here.
create or replace function public.flow_entry_unstick()
returns trigger language plpgsql set search_path = public as $$
declare v jsonb := to_jsonb(new); v_who text;
begin
  if tg_table_name = 'flow_qc_receipts' then
    v_who := lower(btrim(coalesce(v->>'giver', '')));
    -- the tailor who reported it has handed pieces in (or the office marked it): his Stitching step moves again
    if v_who <> '' then
      update flow_steps s set status = 'active', updated_at = now()
       where s.pipeline_id = (v->>'pipeline_id')::uuid and s.kind = 'stitching' and s.status = 'blocked'
         and (btrim(coalesce(s.stuck_by, '')) = '' or lower(btrim(s.stuck_by)) = v_who)
         and exists (select 1 from jsonb_array_elements(s.people) c where lower(btrim(coalesce(c->>'name', ''))) = v_who);
    end if;
    -- and the QC step the receipt is on
    update flow_steps s set status = 'active', updated_at = now()
     where s.id = (v->>'step_id')::uuid and s.status = 'blocked';
  else
    v_who := lower(btrim(coalesce(v->>'entered_by', '')));
    update flow_steps s set status = 'active', updated_at = now()
     where s.id = (v->>'step_id')::uuid and s.status = 'blocked'
       and (tg_table_name <> 'flow_cut_entries' or btrim(coalesce(s.stuck_by, '')) = '' or v_who = '' or lower(btrim(s.stuck_by)) = v_who);
  end if;
  return null;
end $$;
revoke all on function public.flow_entry_unstick() from public, anon, authenticated;
create or replace trigger flow_cut_entries_unstick after insert on public.flow_cut_entries
  for each row execute function public.flow_entry_unstick();
create or replace trigger flow_qc_receipts_unstick after insert on public.flow_qc_receipts
  for each row execute function public.flow_entry_unstick();
create or replace trigger flow_stock_entries_unstick after insert on public.flow_stock_entries
  for each row execute function public.flow_entry_unstick();

-- The steps that wait today are looked at once with the new test.
select public.flow_steps_settle(p.id) from public.flow_pipelines p where p.status in ('planning', 'running');
