-- Flow floor — fixes from running the built screens against real situations.
--
-- WHY: owner, 8 Dec 2026 ("Once implemented run for any other practical
-- issues"). Walking through a normal week on the floor with the first version
-- (20261208140000_flow_floor) turned up these:
--
--   1. A stuck cutting job blocked everything behind it. The cutting master
--      taps "stuck: fabric is short" and then could not write down what he
--      cut of the NEXT design until admin acted — and admin had no clean way
--      to act (the step is not done). A stuck cutting step now goes to the
--      back of the queue and comes back to the front when admin clears it.
--      (A tailor's job stays strict, as the owner asked: admin frees him by
--      changing his card.)
--   2. A cutting step whose cards are all cut stayed first in the queue when
--      the step itself was not "done" (cards given out for fewer pieces than
--      the step plans, or a step with no planned number). Nothing was left to
--      cut, yet nothing else could be entered. Such a step now leaves the
--      queue; the pipeline screen still shows it short.
--   3. Two cutting masters: once one of them had written an entry, the step
--      vanished from the other's queue although unclaimed cards were left.
--   4. One card without a number hid the plan of the others (a job with a
--      30-piece card and a blank card had "no plan" and could never finish).
--      Planned is now the total of the cards that carry a number, the same
--      rule the pipeline screen uses.
--   5. Admin's pipeline screen could overwrite the floor's numbers. The
--      screen saves the whole card list; if a floor entry arrived after admin
--      opened the pipeline, the next thing admin changed wrote the OLD Done
--      back. A card whose Done comes from entries is now recounted from the
--      entries whenever the card list is saved, so entries always win.
--   6. "Admin will know at once" was only true if admin was looking at Flow.
--      Marking a step stuck now also puts a notice in the bell of every
--      active admin and manager who has Flow.
--   7. The work order is many pipelines at once: flow_set_work_order() saves
--      it in one go (an empty list = back to due-date order).
--   8. A save sent twice was kept twice. On a weak network the entry can
--      reach the server while the phone still says "not saved"; the person
--      taps again and the count doubles — and the floor cannot delete. Each
--      save now carries a key made by the phone (client_key): the same key
--      arriving again changes nothing and answers with the fresh picture, so
--      the phone then shows what was really saved.

-- ── 4 · Tailors' jobs: planned = the cards that carry a number ──────────────
create or replace function public.flow_floor_stitch_jobs()
returns table (pipeline_id uuid, step_id uuid, who text, who_key text, component text, planned numeric, done numeric, ready boolean, seq int)
language sql stable set search_path = public as $$
  with cards as (
    select p.id as pipeline_id, p.flow_number, p.work_rank, coalesce(s.due_date, p.due_date) as due, s.id as step_id,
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
           min(c.flow_number) as flow_number, min(c.work_rank) as work_rank, min(c.due) as due,
           sum(c.planned) as planned,   -- null only when no card has a number
           sum(c.done) as done, bool_and(c.ready) as ready
      from cards c group by c.pipeline_id, c.step_id, c.who_key, c.component
  )
  select j.pipeline_id, j.step_id, j.who, j.who_key, j.component, j.planned, j.done, j.ready,
         row_number() over (partition by j.who_key
           order by (j.done > 0) desc, j.ready desc, j.work_rank nulls last, j.due nulls last, j.flow_number, j.component)::int
    from jobs j where j.planned is null or j.done < j.planned
$$;
revoke all on function public.flow_floor_stitch_jobs() from public, anon, authenticated;

-- ── 1 · 2 · 3 · The cutting queue ───────────────────────────────────────────
-- A step is a cutting master's when a card carries his name, or a card is
-- still without a name, or the step has no cards and names nobody (or him).
-- It leaves the queue when every piece and size that has a number is cut.
-- A stuck step waits at the back.
create or replace function public.flow_floor_cut_queue(p_name text)
returns table (pipeline_id uuid, step_id uuid, ready boolean, started boolean, seq int)
language sql stable set search_path = public as $$
  with jobs as (
    select p.id as pipeline_id, s.id as step_id, p.flow_number, p.work_rank, coalesce(s.due_date, p.due_date) as due, s.x,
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
         row_number() over (order by j.stuck, j.started desc, j.ready desc, j.work_rank nulls last, j.due nulls last, j.flow_number, j.x)::int
    from jobs j
$$;
revoke all on function public.flow_floor_cut_queue(text) from public, anon, authenticated;

-- ── 5 · Entries always win over a saved card list ───────────────────────────
-- A cutting card that has cut entries (its piece and size, by its person) and
-- a tailor's card that QC has received pieces for are recounted from those
-- entries whenever the step's card list is written. Cards with no entries
-- keep the number typed on the pipeline screen, as before.
create or replace function public.flow_steps_people_guard()
returns trigger language plpgsql set search_path = public as $$
declare
  v jsonb := new.people; t record; v_new numeric; v_changed boolean := false; v_done numeric; v_any numeric;
begin
  if new.kind not in ('cutting', 'stitching') then return new; end if;
  if jsonb_typeof(v) is distinct from 'array' then return new; end if;
  if jsonb_array_length(v) = 0 then return new; end if;
  for t in select (x.i - 1)::int as idx, x.c from jsonb_array_elements(v) with ordinality as x(c, i) loop
    v_new := null;
    if btrim(coalesce(t.c->>'name', '')) = '' then
      continue;
    elsif new.kind = 'cutting' then
      select sum(e.qty) into v_new from flow_cut_entries e
       where e.step_id = new.id
         and upper(btrim(coalesce(e.component, ''))) = upper(btrim(coalesce(t.c->>'component', '')))
         and upper(btrim(coalesce(e.size, ''))) = upper(btrim(coalesce(t.c->>'size', '')))
         and lower(btrim(coalesce(e.entered_by, ''))) = lower(btrim(t.c->>'name'));
    elsif exists (select 1 from flow_qc_receipts r
                   where r.pipeline_id = new.pipeline_id
                     and lower(btrim(coalesce(r.giver, ''))) = lower(btrim(t.c->>'name'))
                     and (btrim(coalesce(t.c->>'component', '')) = '' or upper(btrim(r.component)) = upper(btrim(t.c->>'component')))
                     and (btrim(coalesce(t.c->>'size', '')) = '' or upper(btrim(coalesce(r.size, ''))) = upper(btrim(t.c->>'size')))) then
      v_new := public.flow_card_passed(new.pipeline_id, t.c->>'name', t.c->>'component', t.c->>'size');
    end if;
    if v_new is not null and v_new is distinct from coalesce(nullif(t.c->>'done', '')::numeric, 0) then
      v := jsonb_set(v, array[t.idx::text, 'done'], to_jsonb(trim_scale(v_new)));
      v_changed := true;
    end if;
  end loop;
  if not v_changed then return new; end if;
  -- Done and status follow the corrected cards, by the rule of flow_step_cards_apply.
  select coalesce(min(g.t), 0), coalesce(sum(g.t), 0) into v_done, v_any from (
    select sum(coalesce(nullif(c->>'done', '')::numeric, 0)) as t
      from jsonb_array_elements(v) c group by upper(btrim(coalesce(c->>'component', '')))) g;
  new.people := v;
  new.qty_done := v_done;
  new.status := case
    when new.qty_planned is not null and new.qty_planned > 0 and v_done >= new.qty_planned then 'done'
    when new.status = 'done' and new.qty_planned is not null and new.qty_planned > 0 and v_done < new.qty_planned then 'active'
    when v_any > 0 and new.status = 'planned' then 'active'
    else new.status end;
  return new;
end $$;
create trigger flow_steps_people_guard before update of people on public.flow_steps
  for each row when (new.people is distinct from old.people) execute function public.flow_steps_people_guard();

-- ── 8 · A save sent twice is kept once ──────────────────────────────────────
-- client_key: made by the phone when the entry form opens, sent with the save.
-- One save can be several rows (a size each; for QC also a piece each), so the
-- key is unique together with the piece and the size.
alter table public.flow_cut_entries add column client_key uuid;
alter table public.flow_qc_receipts add column client_key uuid;
alter table public.flow_stock_entries add column client_key uuid;
comment on column public.flow_cut_entries.client_key is 'Floor screens: the key of the save that made this row; the same key sent again is ignored.';
comment on column public.flow_qc_receipts.client_key is 'Floor screens: the key of the save that made this row; the same key sent again is ignored.';
comment on column public.flow_stock_entries.client_key is 'Floor screens: the key of the save that made this row; the same key sent again is ignored.';
create unique index flow_cut_entries_client_key on public.flow_cut_entries (client_key, coalesce(component, ''), coalesce(size, '')) where client_key is not null;
create unique index flow_qc_receipts_client_key on public.flow_qc_receipts (client_key, component, coalesce(size, '')) where client_key is not null;
create unique index flow_stock_entries_client_key on public.flow_stock_entries (client_key, coalesce(size, '')) where client_key is not null;

-- The picture handed to a person: each entry now carries its key, so the
-- phone can show what a save really wrote. Otherwise as before.
create or replace function public.flow_floor_load(p_person uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v public.flow_people := public.flow_floor_person(p_person, array['tailor', 'cutting', 'qc', 'stock']);
  v_key text;
begin
  v_key := lower(btrim(v.name));
  return jsonb_build_object(
    'person', jsonb_build_object('id', v.id, 'name', v.name, 'kind', v.kind),
    'today', (now() at time zone 'Asia/Kolkata')::date,
    'jobs', case v.kind
      when 'tailor' then (select coalesce(jsonb_agg(to_jsonb(j) order by j.seq), '[]'::jsonb) from public.flow_floor_stitch_jobs() j where j.who_key = v_key)
      when 'qc' then (select coalesce(jsonb_agg(to_jsonb(j) order by j.who_key, j.seq), '[]'::jsonb) from public.flow_floor_stitch_jobs() j)
      when 'cutting' then (select coalesce(jsonb_agg(to_jsonb(q) order by q.seq), '[]'::jsonb) from public.flow_floor_cut_queue(v.name) q)
      else '[]'::jsonb end,
    'tailors', case when v.kind = 'qc'
      then (select coalesce(jsonb_agg(f.name order by lower(f.name)), '[]'::jsonb) from flow_people f where f.is_active and f.kind = 'tailor')
      else '[]'::jsonb end,
    'pipelines', coalesce((
      select jsonb_agg(x.j order by x.flow_number) from (
        select p.flow_number, jsonb_build_object(
          'id', p.id, 'flow_number', p.flow_number, 'title', p.title, 'sku', p.sku, 'pieces', p.pieces, 'sizes', p.sizes,
          'status', p.status, 'due_date', p.due_date, 'work_rank', p.work_rank, 'updated_at', p.updated_at,
          'steps', (select coalesce(jsonb_agg(jsonb_build_object(
              'id', s.id, 'kind', s.kind, 'title', s.title, 'status', s.status, 'due_date', s.due_date,
              'notes', case when s.kind in ('cutting', 'stitching', 'qc', 'stock') then s.notes end,
              'qty_planned', s.qty_planned, 'qty_done', s.qty_done, 'unit', s.unit, 'components', s.components,
              'people', case
                when s.kind = 'stitching' and v.kind = 'tailor' then coalesce((select jsonb_agg(c) from jsonb_array_elements(s.people) c where lower(btrim(coalesce(c->>'name', ''))) = v_key), '[]'::jsonb)
                when s.kind in ('cutting', 'stitching') then s.people
                else '[]'::jsonb end,
              'stuck', case when s.status = 'blocked' and s.stuck_at is not null
                then jsonb_build_object('reason', s.stuck_reason, 'note', s.stuck_note, 'by', s.stuck_by, 'at', s.stuck_at) end
            ) order by s.x, s.created_at), '[]'::jsonb) from flow_steps s where s.pipeline_id = p.id),
          'edges', (select coalesce(jsonb_agg(jsonb_build_object('from_step', e.from_step, 'to_step', e.to_step)), '[]'::jsonb)
                      from flow_edges e where e.pipeline_id = p.id),
          'files', case when v.kind in ('tailor', 'cutting')
            then (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'step_id', a.step_id, 'name', a.name, 'path', a.path, 'type', a.type, 'size', a.size)
                    order by a.created_at desc), '[]'::jsonb) from flow_attachments a
                   where a.pipeline_id = p.id and public.flow_file_on_floor(a.path))
            else '[]'::jsonb end,
          'cuts', case when v.kind = 'cutting'
            then (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'step_id', c.step_id, 'component', c.component, 'size', c.size, 'qty', c.qty,
                    'entry_date', c.entry_date, 'note', c.note, 'entered_by', c.entered_by, 'created_at', c.created_at, 'client_key', c.client_key)
                    order by c.entry_date desc, c.created_at desc), '[]'::jsonb)
                    from flow_cut_entries c where c.pipeline_id = p.id and lower(btrim(coalesce(c.entered_by, ''))) = v_key)
            else '[]'::jsonb end,
          'qc', case when v.kind in ('tailor', 'qc', 'stock')
            then (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'step_id', r.step_id, 'component', r.component, 'giver', r.giver, 'size', r.size,
                    'qty', r.qty, 'entry_date', r.entry_date, 'note', r.note,
                    'entered_by', coalesce(r.entered_by, (select pr.full_name from profiles pr where pr.id = r.created_by)), 'created_at', r.created_at, 'client_key', r.client_key)
                    order by r.entry_date desc, r.created_at desc), '[]'::jsonb)
                    from flow_qc_receipts r where r.pipeline_id = p.id
                     and (v.kind <> 'tailor' or lower(btrim(coalesce(r.giver, ''))) = v_key))
            else '[]'::jsonb end,
          'stock', case when v.kind = 'stock'
            then (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'step_id', t.step_id, 'size', t.size, 'qty', t.qty, 'entry_date', t.entry_date,
                    'note', t.note, 'entered_by', coalesce(t.entered_by, (select pr.full_name from profiles pr where pr.id = t.created_by)), 'created_at', t.created_at, 'client_key', t.client_key)
                    order by t.entry_date desc, t.created_at desc), '[]'::jsonb)
                    from flow_stock_entries t where t.pipeline_id = p.id)
            else '[]'::jsonb end
        ) as j
          from flow_pipelines p
         where (p.status = 'running' or (p.status = 'done' and p.updated_at > now() - interval '45 days'))
           and exists (select 1 from flow_steps s where s.pipeline_id = p.id
                        and s.kind = case v.kind when 'tailor' then 'stitching' when 'cutting' then 'cutting' when 'qc' then 'qc' else 'stock' end
                        and (v.kind <> 'tailor' or exists (select 1 from jsonb_array_elements(s.people) c where lower(btrim(coalesce(c->>'name', ''))) = v_key)))
      ) x), '[]'::jsonb)
  );
end $$;
revoke all on function public.flow_floor_load(uuid) from public, anon;
grant execute on function public.flow_floor_load(uuid) to authenticated;

-- Cutting master: "this is what I cut" — as before, with the key (p_key).
-- The three save functions get the key as a new, required argument, so they
-- are new functions beside the keyless ones of the first migration. Those are
-- left as they are — nothing is dropped here — and the app no longer calls
-- them.
create or replace function public.flow_floor_cut(p_person uuid, p_step uuid, p_component text, p_lots jsonb, p_date date, p_key uuid, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v public.flow_people := public.flow_floor_person(p_person, array['cutting']);
  v_pipe uuid; v_cur uuid; v_n int;
begin
  if p_key is not null then   -- the same save arriving again: nothing to do
    perform pg_advisory_xact_lock(hashtextextended(p_key::text, 0));
    if exists (select 1 from flow_cut_entries where client_key = p_key) then return public.flow_floor_load(p_person); end if;
  end if;
  select s.pipeline_id into v_pipe from flow_steps s join flow_pipelines p on p.id = s.pipeline_id
   where s.id = p_step and s.kind = 'cutting' and s.status <> 'done' and p.status = 'running';
  if not found then raise exception 'floor:step_closed' using errcode = '23514'; end if;
  if p_date is null or p_date > (now() at time zone 'Asia/Kolkata')::date then raise exception 'floor:future_date' using errcode = '23514'; end if;
  select q.step_id into v_cur from public.flow_floor_cut_queue(v.name) q where q.seq = 1;
  if v_cur is distinct from p_step then raise exception 'floor:not_current' using errcode = '23514'; end if;
  insert into flow_cut_entries (pipeline_id, step_id, component, size, qty, entry_date, note, person_id, entered_by, client_key)
  select v_pipe, p_step, nullif(upper(btrim(coalesce(p_component, ''))), ''), nullif(l.size, ''), l.qty, p_date,
         nullif(left(btrim(coalesce(p_note, '')), 300), ''), v.id, v.name, p_key
    from public.flow_floor_lots(p_lots) l;
  get diagnostics v_n = row_count;
  if v_n = 0 then raise exception 'floor:nothing' using errcode = '23514'; end if;
  return public.flow_floor_load(p_person);
end $$;
revoke all on function public.flow_floor_cut(uuid, uuid, text, jsonb, date, uuid, text) from public, anon;
grant execute on function public.flow_floor_cut(uuid, uuid, text, jsonb, date, uuid, text) to authenticated;

-- Ready stock: "these whole sets went to stock" — as before, with the key.
create or replace function public.flow_floor_stock(p_person uuid, p_step uuid, p_lots jsonb, p_date date, p_key uuid, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v public.flow_people := public.flow_floor_person(p_person, array['stock']);
  v_pipe uuid; v_l record; v_sets numeric; v_in numeric; v_sized boolean;
begin
  if p_key is not null then   -- the same save arriving again: nothing to do
    perform pg_advisory_xact_lock(hashtextextended(p_key::text, 0));
    if exists (select 1 from flow_stock_entries where client_key = p_key) then return public.flow_floor_load(p_person); end if;
  end if;
  select s.pipeline_id into v_pipe from flow_steps s join flow_pipelines p on p.id = s.pipeline_id
   where s.id = p_step and s.kind = 'stock' and p.status = 'running';
  if not found then raise exception 'floor:step_closed' using errcode = '23514'; end if;
  if p_date is null or p_date > (now() at time zone 'Asia/Kolkata')::date then raise exception 'floor:future_date' using errcode = '23514'; end if;
  if not exists (select 1 from public.flow_floor_lots(p_lots)) then raise exception 'floor:nothing' using errcode = '23514'; end if;
  v_sized := exists (select 1 from flow_steps s cross join lateral public.flow_qc_size_sets(s.id, s.components) t
                      where s.pipeline_id = v_pipe and s.kind = 'qc');
  if v_sized then
    for v_l in select l.size, l.qty from public.flow_floor_lots(p_lots) l loop
      if v_l.size = '' then raise exception 'floor:size_needed' using errcode = '23514'; end if;
      select coalesce(sum(t.qty), 0) into v_sets from flow_steps s cross join lateral public.flow_qc_size_sets(s.id, s.components) t
       where s.pipeline_id = v_pipe and s.kind = 'qc' and t.size = v_l.size;
      select coalesce(sum(e.qty), 0) into v_in from flow_stock_entries e
       where e.pipeline_id = v_pipe and upper(btrim(coalesce(e.size, ''))) = v_l.size;
      if v_in + v_l.qty > v_sets then
        raise exception 'floor:over_size' using errcode = '23514',
          detail = jsonb_build_object('size', v_l.size, 'can', greatest(v_sets - v_in, 0), 'typed', v_l.qty)::text;
      end if;
    end loop;
  end if;
  insert into flow_stock_entries (pipeline_id, step_id, entry_date, size, qty, note, person_id, entered_by, client_key)
  select v_pipe, p_step, p_date, nullif(l.size, ''), l.qty, nullif(left(btrim(coalesce(p_note, '')), 300), ''), v.id, v.name, p_key
    from public.flow_floor_lots(p_lots) l;
  return public.flow_floor_load(p_person);
end $$;
revoke all on function public.flow_floor_stock(uuid, uuid, jsonb, date, uuid, text) from public, anon;
grant execute on function public.flow_floor_stock(uuid, uuid, jsonb, date, uuid, text) to authenticated;

-- ── 4 · 8 · QC: the same planned rule, and a save sent twice is kept once ───
create or replace function public.flow_floor_qc(p_person uuid, p_step uuid, p_giver text, p_components text[], p_lots jsonb, p_date date, p_key uuid, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v public.flow_people := public.flow_floor_person(p_person, array['qc']);
  v_pipe uuid; v_giver text := btrim(coalesce(p_giver, '')); v_key text; v_comps text[]; v_job record; v_c text; v_card record; v_got numeric;
begin
  if p_key is not null then   -- the same save arriving again: nothing to do
    perform pg_advisory_xact_lock(hashtextextended(p_key::text, 0));
    if exists (select 1 from flow_qc_receipts where client_key = p_key) then return public.flow_floor_load(p_person); end if;
  end if;
  v_key := lower(v_giver);
  select s.pipeline_id into v_pipe from flow_steps s join flow_pipelines p on p.id = s.pipeline_id
   where s.id = p_step and s.kind = 'qc' and p.status = 'running';
  if not found then raise exception 'floor:step_closed' using errcode = '23514'; end if;
  if p_date is null or p_date > (now() at time zone 'Asia/Kolkata')::date then raise exception 'floor:future_date' using errcode = '23514'; end if;
  if v_giver = '' then raise exception 'floor:giver' using errcode = '23514'; end if;
  select coalesce(array_agg(distinct upper(btrim(c))), '{}'::text[]) into v_comps
    from unnest(coalesce(p_components, '{}'::text[])) c where btrim(c) <> '';
  if cardinality(v_comps) = 0 then raise exception 'floor:component' using errcode = '23514'; end if;
  if not exists (select 1 from public.flow_floor_lots(p_lots)) then raise exception 'floor:nothing' using errcode = '23514'; end if;

  select j.* into v_job from public.flow_floor_stitch_jobs() j where j.who_key = v_key and j.seq = 1;
  if found then
    v_giver := v_job.who;
    if v_job.pipeline_id <> v_pipe or (v_job.component <> '' and v_comps <> array[v_job.component]) then
      raise exception 'floor:not_current' using errcode = '23514', detail = (
        select jsonb_build_object('name', v_job.who, 'number', p.flow_number, 'sku', coalesce(p.sku, p.title), 'component', v_job.component)::text
          from flow_pipelines p where p.id = v_job.pipeline_id);
    end if;
    foreach v_c in array v_comps loop
      for v_card in
        -- each lot lands on his card of that size, else on his card without a size
        select t.sz as card_size, t.planned, sum(l.qty) as typed, min(l.size) as first_size, bool_or(t.sz is null) as missing
          from public.flow_floor_lots(p_lots) l
          left join lateral (
            select k.sz, k.planned from (
              select upper(btrim(coalesce(c->>'size', ''))) as sz,
                     sum(nullif(c->>'planned', '')::numeric) as planned   -- null only when no card has a number
                from flow_steps s cross join lateral jsonb_array_elements(s.people) c
               where s.id = v_job.step_id and lower(btrim(coalesce(c->>'name', ''))) = v_key
                 and upper(btrim(coalesce(c->>'component', ''))) = v_job.component
               group by 1) k
             where k.sz in (l.size, '') order by (k.sz = l.size) desc limit 1) t on true
         group by t.sz, t.planned
      loop
        if v_card.missing then
          raise exception 'floor:no_card_size' using errcode = '23514',
            detail = jsonb_build_object('name', v_job.who, 'size', v_card.first_size)::text;
        end if;
        if v_card.planned is not null then
          v_got := public.flow_card_received(v_pipe, v_key, v_c, v_card.card_size);
          if v_got + v_card.typed > v_card.planned then
            raise exception 'floor:over_card' using errcode = '23514',
              detail = jsonb_build_object('name', v_job.who, 'size', v_card.card_size, 'have', greatest(v_card.planned - v_got, 0), 'typed', v_card.typed)::text;
          end if;
        end if;
      end loop;
    end loop;
  end if;

  insert into flow_qc_receipts (pipeline_id, step_id, component, giver, size, qty, entry_date, note, person_id, entered_by, client_key)
  select v_pipe, p_step, c, v_giver, nullif(l.size, ''), l.qty, p_date, nullif(left(btrim(coalesce(p_note, '')), 300), ''), v.id, v.name, p_key
    from unnest(v_comps) c cross join public.flow_floor_lots(p_lots) l;
  return public.flow_floor_load(p_person);
end $$;
revoke all on function public.flow_floor_qc(uuid, uuid, text, text[], jsonb, date, uuid, text) from public, anon;
grant execute on function public.flow_floor_qc(uuid, uuid, text, text[], jsonb, date, uuid, text) to authenticated;

-- ── 6 · Stuck: admin is told in the bell ────────────────────────────────────
create or replace function public.flow_floor_stuck(p_person uuid, p_step uuid, p_reason text, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v public.flow_people := public.flow_floor_person(p_person, array['tailor', 'cutting']);
  v_was text; v_step record;
begin
  if btrim(coalesce(p_reason, '')) = '' then raise exception 'floor:reason' using errcode = '23514'; end if;
  select s.status, s.kind, s.title, p.flow_number, coalesce(p.sku, p.title) as code into v_step
    from flow_steps s join flow_pipelines p on p.id = s.pipeline_id
   where s.id = p_step and s.status <> 'done' and p.status = 'running'
     and ((v.kind = 'cutting' and s.kind = 'cutting')
       or (v.kind = 'tailor' and s.kind = 'stitching'
           and exists (select 1 from jsonb_array_elements(s.people) c where lower(btrim(coalesce(c->>'name', ''))) = lower(btrim(v.name)))))
     for update of s;
  if not found then raise exception 'floor:step_closed' using errcode = '23514'; end if;
  v_was := v_step.status;
  update flow_steps s set status = 'blocked', stuck_reason = left(btrim(p_reason), 80),
         stuck_note = nullif(left(btrim(coalesce(p_note, '')), 500), ''), stuck_by = v.name, stuck_at = now(), updated_at = now()
   where s.id = p_step;
  -- Told once, not again while it is already stuck. No entity_id: a notice with one opens Inventory.
  if v_was <> 'blocked' then
    insert into notifications (user_id, title, message, type, entity_type)
    select pr.id, 'Flow: a step is stuck',
           format('F-%s %s · %s — %s%s (%s)', v_step.flow_number, v_step.code,
                  coalesce(nullif(btrim(v_step.title), ''), initcap(v_step.kind)), left(btrim(p_reason), 80),
                  coalesce(': ' || nullif(left(btrim(coalesce(p_note, '')), 200), ''), ''), v.name),
           'warning', 'flow_step'
      from profiles pr
     where pr.is_active is not false and pr.role in ('admin', 'manager')
       and coalesce((pr.module_access->>'flow')::boolean, true);
  end if;
  return public.flow_floor_load(p_person);
end $$;
revoke all on function public.flow_floor_stuck(uuid, uuid, text, text) from public, anon;
grant execute on function public.flow_floor_stuck(uuid, uuid, text, text) to authenticated;

-- ── 7 · The work order, saved in one go ─────────────────────────────────────
-- p_ids: the running pipelines, first = done first. Any other pipeline loses
-- its place (it then follows by due date). An empty list clears the order.
create or replace function public.flow_set_work_order(p_ids uuid[])
returns void language plpgsql security invoker set search_path = public as $$
begin
  if not (select public.app_is_staff()) then
    raise exception 'Only staff can set the work order' using errcode = '42501';
  end if;
  update flow_pipelines p set work_rank = null
   where p.work_rank is not null and not (p.id = any (coalesce(p_ids, '{}'::uuid[])));
  update flow_pipelines p set work_rank = t.ord::int
    from unnest(coalesce(p_ids, '{}'::uuid[])) with ordinality as t(id, ord)
   where p.id = t.id and p.work_rank is distinct from t.ord::int;
end $$;
revoke all on function public.flow_set_work_order(uuid[]) from public, anon;
grant execute on function public.flow_set_work_order(uuid[]) to authenticated;
