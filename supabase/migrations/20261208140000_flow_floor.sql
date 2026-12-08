-- Flow floor screens — the database part.
--
-- WHY: owner, 8 Dec 2026 ("start implementing flow as per the artifacts").
-- The design canvas "Flow floor entry on phone" gives each kind of person on
-- the floor their own phone screen: a tailor sees what to stitch (nothing to
-- type), the cutting master enters what he cut, QC counts the good pieces
-- each tailor brings, ready stock adds whole sets to stock. The pipeline
-- screens stay as they are; these screens read and fill the same steps and
-- cards. Two owner rules are enforced HERE, not only on the screen:
--   * strict order: a tailor's next job stays locked until QC has passed
--     every piece of the job he is on (7 Dec);
--   * no deleting from the floor: a floor person can add an entry but never
--     change or remove one (8 Dec) — a wrong entry is put right on the
--     pipeline screen.
--
-- WHAT
--   profiles.role 'floor'    a login for the phone on the floor. It is not
--                            staff: RLS shows it no business table at all.
--                            Everything it does goes through the
--                            flow_floor_* functions below.
--   flow_people              the people who use the floor screens: a name
--                            and a kind (tailor, cutting, qc, stock). A
--                            tailor's name is the name on his cards.
--   flow_cut_entries         what the cutting master cut: piece, size,
--                            quantity, date, who. Added (and removed by
--                            staff), never edited — like QC receipts and
--                            stock lots.
--   flow_pipelines.work_rank the work order set by admin; empty = by due
--                            date, then pipeline number.
--   flow_steps.stuck_*       why a floor person marked the step Stuck.
--   entered_by / person_id   on receipts and lots: the floor person who
--                            entered them.
--
--   Cards follow the entries. A cutting card's Done is the total of the cut
--   entries for its piece and size; a stitching card's Done is what QC has
--   received from that tailor for its piece and size ("QC's count fills the
--   tailor's card"). Only cards touched by an entry are recounted, so cards
--   typed by hand before this change keep their numbers.
--
--   flow_floor_people / _load / _cut / _qc / _stock / _stuck — SECURITY
--   DEFINER, each checks the caller (active staff, or a floor login) and the
--   person's kind. There is no function that edits or deletes. Refusals are
--   raised as short keys ("floor:over_card") with the numbers in DETAIL; the
--   app turns them into the Hindi or English sentence.
--
--   flow_create also takes the cards and the set's pieces worked out from
--   the admin's "which pieces get work" rules, so a new pipeline opens with
--   its cutting and stitching cards filled.

-- ── 1. A login for the phone on the floor ───────────────────────────────────
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role = any (array['admin', 'manager', 'operator', 'viewer', 'floor']));

create or replace function public.app_is_floor()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from profiles p
    where p.id = (select auth.uid()) and p.is_active is not false and p.role = 'floor'
  )
$$;
revoke all on function public.app_is_floor() from public, anon;
grant execute on function public.app_is_floor() to authenticated, service_role;

-- Files on a job can be opened from the floor (never added or removed there):
-- the pipeline's own files and those on its cutting and stitching steps. A
-- file kept on a purchase or job-work step (a quote, a bill) is not for the
-- floor. The policy below is created after flow_file_on_floor().

create or replace function public.flow_file_on_floor(p_path text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from flow_attachments a left join flow_steps s on s.id = a.step_id
     where a.path = p_path and (a.step_id is null or s.kind in ('cutting', 'stitching'))
  )
$$;
revoke all on function public.flow_file_on_floor(text) from public, anon;
grant execute on function public.flow_file_on_floor(text) to authenticated, service_role;
create policy "flow-files floor read" on storage.objects for select to authenticated
  using (bucket_id = 'flow-files' and (select public.app_is_floor()) and public.flow_file_on_floor(name));

-- ── 2. Flow people ──────────────────────────────────────────────────────────
create table public.flow_people (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> ''),
  kind text not null check (kind in ('tailor', 'cutting', 'qc', 'stock')),
  is_active boolean not null default true,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index flow_people_name_key on public.flow_people (lower(btrim(name)), kind);
alter table public.flow_people enable row level security;
create policy "flow staff read" on public.flow_people for select to authenticated using ((select public.app_is_staff()));
create policy "flow staff insert" on public.flow_people for insert to authenticated with check ((select public.app_is_staff()));
create policy "flow staff update" on public.flow_people for update to authenticated using ((select public.app_is_staff())) with check ((select public.app_is_staff()));
create policy "flow managers delete" on public.flow_people for delete to authenticated
  using (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.is_active is not false and p.role in ('admin', 'manager')));
revoke all on public.flow_people from anon;

-- ── 3. Work order, the Stuck note, who entered ──────────────────────────────
alter table public.flow_pipelines add column work_rank int;
comment on column public.flow_pipelines.work_rank is
  'Admin''s work order for the floor (1 = first). Null = by due date, then pipeline number.';

alter table public.flow_steps
  add column stuck_reason text, add column stuck_note text, add column stuck_by text, add column stuck_at timestamptz;
comment on column public.flow_steps.stuck_reason is
  'Set when a floor person marks the step Stuck (with stuck_note, stuck_by, stuck_at); cleared when the step leaves Stuck.';

alter table public.flow_qc_receipts
  add column person_id uuid references public.flow_people(id) on delete set null, add column entered_by text;
alter table public.flow_stock_entries
  add column person_id uuid references public.flow_people(id) on delete set null, add column entered_by text;

create or replace function public.flow_step_unstuck()
returns trigger language plpgsql set search_path = public as $$
begin
  if old.status = 'blocked' and new.status <> 'blocked' then
    new.stuck_reason := null; new.stuck_note := null; new.stuck_by := null; new.stuck_at := null;
  end if;
  return new;
end $$;
create trigger flow_step_unstuck before update of status on public.flow_steps
  for each row execute function public.flow_step_unstuck();

-- ── 4. What was cut ─────────────────────────────────────────────────────────
create table public.flow_cut_entries (
  id uuid primary key default gen_random_uuid(),
  pipeline_id uuid not null references public.flow_pipelines(id) on delete cascade,
  step_id uuid not null references public.flow_steps(id) on delete cascade,
  component text,          -- the piece, in capitals; null = the whole set
  size text,               -- in capitals; null = no size
  qty numeric(14,3) not null check (qty > 0),
  entry_date date not null default ((now() at time zone 'Asia/Kolkata')::date),
  note text,
  person_id uuid references public.flow_people(id) on delete set null,
  entered_by text,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index flow_cut_entries_step_idx on public.flow_cut_entries (step_id, entry_date desc, created_at desc);
create index flow_cut_entries_pipeline_idx on public.flow_cut_entries (pipeline_id);
alter table public.flow_cut_entries enable row level security;
create policy "flow staff read" on public.flow_cut_entries for select to authenticated using ((select public.app_is_staff()));
create policy "flow staff insert" on public.flow_cut_entries for insert to authenticated with check ((select public.app_is_staff()));
create policy "flow staff delete" on public.flow_cut_entries for delete to authenticated using ((select public.app_is_staff()));
revoke all on public.flow_cut_entries from anon;

-- ── 5. Cards follow the entries ─────────────────────────────────────────────
-- The step's own fields that follow from its cards — the rule peoplePatch()
-- applies in the app: assignee = the names, Done = the smallest piece total
-- (a finished set needs one of each), and the status that goes with it. A
-- step is In progress as soon as any card has something done: 30 lehengas
-- cut and no blouse yet is zero whole sets, but the work has started and the
-- tailor waiting for lehengas can begin.
create or replace function public.flow_step_cards_apply(p_step uuid, p_people jsonb)
returns void language plpgsql set search_path = public as $$
declare v_done numeric; v_any numeric; v_names text;
begin
  select coalesce(min(g.t), 0), coalesce(sum(g.t), 0) into v_done, v_any from (
    select sum(coalesce(nullif(c->>'done', '')::numeric, 0)) as t
      from jsonb_array_elements(p_people) c
     group by upper(btrim(coalesce(c->>'component', '')))) g;
  select string_agg(d.n, ', ' order by d.i) into v_names from (
    select btrim(x.c->>'name') as n, min(x.i) as i
      from jsonb_array_elements(p_people) with ordinality as x(c, i)
     where btrim(coalesce(x.c->>'name', '')) <> '' group by 1) d;
  update flow_steps s set
    people = p_people, assignee = v_names, qty_done = v_done,
    status = case
      when s.qty_planned is not null and s.qty_planned > 0 and v_done >= s.qty_planned then 'done'
      when v_any > 0 and s.status = 'planned' then 'active'
      when s.status = 'done' and s.qty_planned is not null and s.qty_planned > 0 and v_done < s.qty_planned then 'active'
      else s.status end,
    updated_at = now()
  where s.id = p_step;
end $$;
revoke all on function public.flow_step_cards_apply(uuid, jsonb) from public, anon;
grant execute on function public.flow_step_cards_apply(uuid, jsonb) to authenticated, service_role;

-- A cut entry added or removed: the card for that person, piece and size
-- shows the total of the entries. A card with no name yet becomes theirs;
-- no card at all = one is added.
create or replace function public.flow_cut_entries_sync()
returns trigger language plpgsql set search_path = public as $$
declare
  r public.flow_cut_entries;
  v_people jsonb; v_idx int; v_card jsonb; v_sum numeric; v_name text; v_comp text; v_size text;
begin
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  v_name := btrim(coalesce(r.entered_by, ''));
  v_comp := upper(btrim(coalesce(r.component, '')));
  v_size := upper(btrim(coalesce(r.size, '')));
  select people into v_people from flow_steps where id = r.step_id for update;
  if not found then return null; end if;
  select (t.i - 1)::int, t.c into v_idx, v_card
    from jsonb_array_elements(v_people) with ordinality as t(c, i)
   where upper(btrim(coalesce(t.c->>'component', ''))) = v_comp
     and upper(btrim(coalesce(t.c->>'size', ''))) = v_size
     and (lower(btrim(coalesce(t.c->>'name', ''))) = lower(v_name) or btrim(coalesce(t.c->>'name', '')) = '')
   order by (lower(btrim(coalesce(t.c->>'name', ''))) = lower(v_name)) desc, t.i
   limit 1;
  select coalesce(sum(e.qty), 0) into v_sum from flow_cut_entries e
   where e.step_id = r.step_id
     and upper(btrim(coalesce(e.component, ''))) = v_comp
     and upper(btrim(coalesce(e.size, ''))) = v_size
     and lower(btrim(coalesce(e.entered_by, ''))) = lower(v_name);
  if v_idx is null then
    if v_sum = 0 then return null; end if;
    v_people := v_people || jsonb_build_array(
      jsonb_build_object('name', v_name, 'planned', null, 'done', trim_scale(v_sum))
      || case when v_size <> '' then jsonb_build_object('size', v_size) else '{}'::jsonb end
      || case when v_comp <> '' then jsonb_build_object('component', v_comp) else '{}'::jsonb end);
  else
    v_card := v_card || jsonb_build_object('done', trim_scale(v_sum));
    if btrim(coalesce(v_card->>'name', '')) = '' then v_card := v_card || jsonb_build_object('name', v_name); end if;
    v_people := jsonb_set(v_people, array[v_idx::text], v_card);
  end if;
  perform public.flow_step_cards_apply(r.step_id, v_people);
  return null;
end $$;
create trigger flow_cut_entries_sync after insert or delete on public.flow_cut_entries
  for each row execute function public.flow_cut_entries_sync();

-- What QC has received from one person for one piece (and size; '' = any size).
create or replace function public.flow_card_received(p_pipeline uuid, p_who text, p_component text, p_size text)
returns numeric language sql stable set search_path = public as $$
  select coalesce(sum(qty), 0) from flow_qc_receipts
   where pipeline_id = p_pipeline
     and lower(btrim(coalesce(giver, ''))) = lower(btrim(coalesce(p_who, '')))
     and upper(btrim(component)) = upper(btrim(coalesce(p_component, '')))
     and (btrim(coalesce(p_size, '')) = '' or upper(btrim(coalesce(size, ''))) = upper(btrim(p_size)))
$$;
-- The Done of a stitching card: its piece as received by QC — or, for a
-- "whole set" card, the whole sets among what that tailor gave (the smallest
-- piece total; the set is the QC step's list, else the pieces he gave).
create or replace function public.flow_card_passed(p_pipeline uuid, p_who text, p_component text, p_size text)
returns numeric language sql stable set search_path = public as $$
  select case
    when btrim(coalesce(p_component, '')) <> '' then public.flow_card_received(p_pipeline, p_who, p_component, p_size)
    else coalesce((
      select min(public.flow_card_received(p_pipeline, p_who, w.c, p_size)) from (
        select distinct upper(btrim(c)) as c
          from flow_steps s cross join lateral unnest(s.components) c
         where s.pipeline_id = p_pipeline and s.kind = 'qc' and btrim(c) <> ''
        union
        select distinct upper(btrim(r.component))
          from flow_qc_receipts r
         where r.pipeline_id = p_pipeline and lower(btrim(coalesce(r.giver, ''))) = lower(btrim(coalesce(p_who, '')))
           and not exists (select 1 from flow_steps s where s.pipeline_id = p_pipeline and s.kind = 'qc' and cardinality(s.components) > 0)
      ) w), 0)
  end
$$;
revoke all on function public.flow_card_received(uuid, text, text, text) from public, anon;
revoke all on function public.flow_card_passed(uuid, text, text, text) from public, anon;
grant execute on function public.flow_card_received(uuid, text, text, text) to authenticated, service_role;
grant execute on function public.flow_card_passed(uuid, text, text, text) to authenticated, service_role;

-- A QC receipt added or removed: the giver's stitching cards for that piece
-- (or his "whole set" cards) and that size (or his cards without a size) are
-- recounted. A receipt with no giver, or from someone with no card, changes
-- no card.
create or replace function public.flow_qc_receipts_cards()
returns trigger language plpgsql set search_path = public as $$
declare
  r public.flow_qc_receipts; s record; t record;
  v_people jsonb; v_changed boolean; v_name text; v_comp text; v_size text;
begin
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  v_name := lower(btrim(coalesce(r.giver, '')));
  if v_name = '' then return null; end if;
  v_comp := upper(btrim(r.component));
  v_size := upper(btrim(coalesce(r.size, '')));
  for s in select id, people from flow_steps
            where pipeline_id = r.pipeline_id and kind = 'stitching' and jsonb_array_length(people) > 0 for update loop
    v_people := s.people; v_changed := false;
    for t in select (x.i - 1)::int as idx, x.c from jsonb_array_elements(s.people) with ordinality as x(c, i)
              where lower(btrim(coalesce(x.c->>'name', ''))) = v_name
                and upper(btrim(coalesce(x.c->>'component', ''))) in ('', v_comp)
                and upper(btrim(coalesce(x.c->>'size', ''))) in ('', v_size) loop
      v_people := jsonb_set(v_people, array[t.idx::text, 'done'],
        to_jsonb(trim_scale(public.flow_card_passed(r.pipeline_id, v_name, t.c->>'component', t.c->>'size'))));
      v_changed := true;
    end loop;
    if v_changed then perform public.flow_step_cards_apply(s.id, v_people); end if;
  end loop;
  return null;
end $$;
create trigger flow_qc_receipts_cards after insert or delete on public.flow_qc_receipts
  for each row execute function public.flow_qc_receipts_cards();

-- Whole sets size by size (the "per size" part of flow_qc_sets): for each
-- size, the smallest count among the pieces that are received by size.
create or replace function public.flow_qc_size_sets(p_step uuid, p_components text[])
returns table (size text, qty numeric)
language sql stable set search_path = public as $$
  with want as (
    select distinct upper(btrim(c)) as c
      from unnest(case when cardinality(p_components) > 0 then p_components
                       else (select coalesce(array_agg(distinct component), '{}'::text[]) from flow_qc_receipts where step_id = p_step) end) as c
     where btrim(c) <> ''
  ),
  r as (
    select upper(btrim(component)) as c, nullif(upper(btrim(size)), '') as s, sum(qty) as q
      from flow_qc_receipts where step_id = p_step group by 1, 2
  ),
  sized as (select w.c from want w where exists (select 1 from r where r.c = w.c and r.s is not null)),
  sizes as (select distinct r.s from r where r.s is not null and r.c in (select c from sized))
  select z.s, min(coalesce((select r.q from r where r.c = sc.c and r.s = z.s), 0))
    from sizes z cross join sized sc group by z.s
$$;
revoke all on function public.flow_qc_size_sets(uuid, text[]) from public, anon;
grant execute on function public.flow_qc_size_sets(uuid, text[]) to authenticated, service_role;

-- ── 6. The work order ───────────────────────────────────────────────────────
-- A job is "ready" when nothing it waits for (the steps joined into it) is
-- still Planned. Order: a job already started, then ready ones, then the
-- admin's work order, due date and pipeline number.
--
-- Tailors: one job = a tailor's cards for one piece on one stitching step.
-- seq 1 is the job he is on; the rest stay locked until it is fully passed.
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
           case when bool_or(c.planned is null) then null else sum(c.planned) end as planned,
           sum(c.done) as done, bool_and(c.ready) as ready
      from cards c group by c.pipeline_id, c.step_id, c.who_key, c.component
  )
  select j.pipeline_id, j.step_id, j.who, j.who_key, j.component, j.planned, j.done, j.ready,
         row_number() over (partition by j.who_key
           order by (j.done > 0) desc, j.ready desc, j.work_rank nulls last, j.due nulls last, j.flow_number, j.component)::int
    from jobs j where j.planned is null or j.done < j.planned
$$;
-- Cutting: one job = a cutting step. A step that names people is theirs; one
-- that names nobody is every cutting master's.
create or replace function public.flow_floor_cut_queue(p_name text)
returns table (pipeline_id uuid, step_id uuid, ready boolean, started boolean, seq int)
language sql stable set search_path = public as $$
  with jobs as (
    select p.id as pipeline_id, s.id as step_id, p.flow_number, p.work_rank, coalesce(s.due_date, p.due_date) as due, s.x,
           (s.qty_done > 0 or exists (select 1 from flow_cut_entries e where e.step_id = s.id)) as started,
           not exists (select 1 from flow_edges e join flow_steps f on f.id = e.from_step
                        where e.to_step = s.id and f.status = 'planned') as ready
      from flow_pipelines p
      join flow_steps s on s.pipeline_id = p.id and s.kind = 'cutting' and s.status <> 'done'
     where p.status = 'running'
       and ((not exists (select 1 from jsonb_array_elements(s.people) c where btrim(coalesce(c->>'name', '')) <> '')
              and (jsonb_array_length(s.people) > 0 or btrim(coalesce(s.assignee, '')) = ''))
            or exists (select 1 from jsonb_array_elements(s.people) c
                        where lower(btrim(coalesce(c->>'name', ''))) = lower(btrim(coalesce(p_name, ''))))
            or (jsonb_array_length(s.people) = 0 and lower(btrim(coalesce(s.assignee, ''))) = lower(btrim(coalesce(p_name, '')))))
  )
  select j.pipeline_id, j.step_id, j.ready, j.started,
         row_number() over (order by j.started desc, j.ready desc, j.work_rank nulls last, j.due nulls last, j.flow_number, j.x)::int
    from jobs j
$$;
revoke all on function public.flow_floor_stitch_jobs() from public, anon, authenticated;
revoke all on function public.flow_floor_cut_queue(text) from public, anon, authenticated;

-- ── 7. The floor's own doors ────────────────────────────────────────────────
-- Who is asking, and as whom: an active staff user or a floor login, acting
-- as an active Flow person of one of the kinds the action is for.
create or replace function public.flow_floor_person(p_person uuid, p_kinds text[])
returns public.flow_people language plpgsql stable security definer set search_path = public as $$
declare v public.flow_people;
begin
  if not ((select public.app_is_staff()) or (select public.app_is_floor())) then
    raise exception 'floor:not_allowed' using errcode = '42501';
  end if;
  select * into v from flow_people where id = p_person and is_active;
  if not found or not (v.kind = any (p_kinds)) then
    raise exception 'floor:not_allowed' using errcode = '42501';
  end if;
  return v;
end $$;
revoke all on function public.flow_floor_person(uuid, text[]) from public, anon, authenticated;

-- The start screen: who can sign in on this phone.
create or replace function public.flow_floor_people()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not ((select public.app_is_staff()) or (select public.app_is_floor())) then
    raise exception 'floor:not_allowed' using errcode = '42501';
  end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'kind', f.kind)
            order by array_position(array['tailor', 'cutting', 'qc', 'stock'], f.kind), lower(f.name)), '[]'::jsonb)
            from flow_people f where f.is_active);
end $$;
revoke all on function public.flow_floor_people() from public, anon;
grant execute on function public.flow_floor_people() to authenticated;

-- Everything one person's screens show: the running pipelines of their part
-- of Flow (and the ones finished in the last 45 days, for history), their
-- place in the work order, and the entries. A tailor gets only his own cards
-- and the receipts of his own pieces.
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
                    'entry_date', c.entry_date, 'note', c.note, 'entered_by', c.entered_by, 'created_at', c.created_at)
                    order by c.entry_date desc, c.created_at desc), '[]'::jsonb)
                    from flow_cut_entries c where c.pipeline_id = p.id and lower(btrim(coalesce(c.entered_by, ''))) = v_key)
            else '[]'::jsonb end,
          'qc', case when v.kind in ('tailor', 'qc', 'stock')
            then (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'step_id', r.step_id, 'component', r.component, 'giver', r.giver, 'size', r.size,
                    'qty', r.qty, 'entry_date', r.entry_date, 'note', r.note,
                    'entered_by', coalesce(r.entered_by, (select pr.full_name from profiles pr where pr.id = r.created_by)), 'created_at', r.created_at)
                    order by r.entry_date desc, r.created_at desc), '[]'::jsonb)
                    from flow_qc_receipts r where r.pipeline_id = p.id
                     and (v.kind <> 'tailor' or lower(btrim(coalesce(r.giver, ''))) = v_key))
            else '[]'::jsonb end,
          'stock', case when v.kind = 'stock'
            then (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'step_id', t.step_id, 'size', t.size, 'qty', t.qty, 'entry_date', t.entry_date,
                    'note', t.note, 'entered_by', coalesce(t.entered_by, (select pr.full_name from profiles pr where pr.id = t.created_by)), 'created_at', t.created_at)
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

-- The lots typed on a floor screen, cleaned: one row for each size, only
-- whole quantities above zero. Sizes in capitals; '' = no size.
create or replace function public.flow_floor_lots(p_lots jsonb)
returns table (size text, qty numeric) language sql immutable set search_path = public as $$
  select upper(btrim(coalesce(l->>'size', ''))), sum(round((l->>'qty')::numeric, 3))
    from jsonb_array_elements(case when jsonb_typeof(p_lots) = 'array' then p_lots else '[]'::jsonb end) l
   where case when coalesce(l->>'qty', '') ~ '^\d{1,6}(\.\d{1,3})?$' then (l->>'qty')::numeric > 0 else false end
   group by 1
$$;
revoke all on function public.flow_floor_lots(jsonb) from public, anon, authenticated;

-- Cutting master: "this is what I cut" — for the job he is on, and no other.
create or replace function public.flow_floor_cut(p_person uuid, p_step uuid, p_component text, p_lots jsonb, p_date date, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v public.flow_people := public.flow_floor_person(p_person, array['cutting']);
  v_pipe uuid; v_cur uuid; v_n int;
begin
  select s.pipeline_id into v_pipe from flow_steps s join flow_pipelines p on p.id = s.pipeline_id
   where s.id = p_step and s.kind = 'cutting' and s.status <> 'done' and p.status = 'running';
  if not found then raise exception 'floor:step_closed' using errcode = '23514'; end if;
  if p_date is null or p_date > (now() at time zone 'Asia/Kolkata')::date then raise exception 'floor:future_date' using errcode = '23514'; end if;
  select q.step_id into v_cur from public.flow_floor_cut_queue(v.name) q where q.seq = 1;
  if v_cur is distinct from p_step then raise exception 'floor:not_current' using errcode = '23514'; end if;
  insert into flow_cut_entries (pipeline_id, step_id, component, size, qty, entry_date, note, person_id, entered_by)
  select v_pipe, p_step, nullif(upper(btrim(coalesce(p_component, ''))), ''), nullif(l.size, ''), l.qty, p_date,
         nullif(left(btrim(coalesce(p_note, '')), 300), ''), v.id, v.name
    from public.flow_floor_lots(p_lots) l;
  get diagnostics v_n = row_count;
  if v_n = 0 then raise exception 'floor:nothing' using errcode = '23514'; end if;
  return public.flow_floor_load(p_person);
end $$;
revoke all on function public.flow_floor_cut(uuid, uuid, text, jsonb, date, text) from public, anon;
grant execute on function public.flow_floor_cut(uuid, uuid, text, jsonb, date, text) to authenticated;

-- QC: "these good pieces came in, from this person". A tailor with open work
-- can only hand in the job he is on, and never more than his card says.
-- Anyone else (a job worker, the store) is taken as typed.
create or replace function public.flow_floor_qc(p_person uuid, p_step uuid, p_giver text, p_components text[], p_lots jsonb, p_date date, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v public.flow_people := public.flow_floor_person(p_person, array['qc']);
  v_pipe uuid; v_giver text := btrim(coalesce(p_giver, '')); v_key text; v_comps text[]; v_job record; v_c text; v_card record; v_got numeric;
begin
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
                     case when bool_or(nullif(c->>'planned', '') is null) then null else sum(nullif(c->>'planned', '')::numeric) end as planned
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

  insert into flow_qc_receipts (pipeline_id, step_id, component, giver, size, qty, entry_date, note, person_id, entered_by)
  select v_pipe, p_step, c, v_giver, nullif(l.size, ''), l.qty, p_date, nullif(left(btrim(coalesce(p_note, '')), 300), ''), v.id, v.name
    from unnest(v_comps) c cross join public.flow_floor_lots(p_lots) l;
  return public.flow_floor_load(p_person);
end $$;
revoke all on function public.flow_floor_qc(uuid, uuid, text, text[], jsonb, date, text) from public, anon;
grant execute on function public.flow_floor_qc(uuid, uuid, text, text[], jsonb, date, text) to authenticated;

-- Ready stock: "these whole sets went to stock". Size by size it can never be
-- more than the whole sets QC has in that size; the total is checked by the
-- flow_stock_entries_guard trigger, as on the pipeline screen.
create or replace function public.flow_floor_stock(p_person uuid, p_step uuid, p_lots jsonb, p_date date, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v public.flow_people := public.flow_floor_person(p_person, array['stock']);
  v_pipe uuid; v_l record; v_sets numeric; v_in numeric; v_sized boolean;
begin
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
  insert into flow_stock_entries (pipeline_id, step_id, entry_date, size, qty, note, person_id, entered_by)
  select v_pipe, p_step, p_date, nullif(l.size, ''), l.qty, nullif(left(btrim(coalesce(p_note, '')), 300), ''), v.id, v.name
    from public.flow_floor_lots(p_lots) l;
  return public.flow_floor_load(p_person);
end $$;
revoke all on function public.flow_floor_stock(uuid, uuid, jsonb, date, text) from public, anon;
grant execute on function public.flow_floor_stock(uuid, uuid, jsonb, date, text) to authenticated;

-- "I am stuck": a tailor on his own stitching step, a cutting master on a
-- cutting step. The step turns Stuck and keeps why; admin clears it by
-- changing the status on the pipeline screen.
create or replace function public.flow_floor_stuck(p_person uuid, p_step uuid, p_reason text, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v public.flow_people := public.flow_floor_person(p_person, array['tailor', 'cutting']);
begin
  if btrim(coalesce(p_reason, '')) = '' then raise exception 'floor:reason' using errcode = '23514'; end if;
  update flow_steps s set status = 'blocked', stuck_reason = left(btrim(p_reason), 80),
         stuck_note = nullif(left(btrim(coalesce(p_note, '')), 500), ''), stuck_by = v.name, stuck_at = now(), updated_at = now()
   where s.id = p_step and s.status <> 'done'
     and exists (select 1 from flow_pipelines p where p.id = s.pipeline_id and p.status = 'running')
     and ((v.kind = 'cutting' and s.kind = 'cutting')
       or (v.kind = 'tailor' and s.kind = 'stitching'
           and exists (select 1 from jsonb_array_elements(s.people) c where lower(btrim(coalesce(c->>'name', ''))) = lower(btrim(v.name)))));
  if not found then raise exception 'floor:step_closed' using errcode = '23514'; end if;
  return public.flow_floor_load(p_person);
end $$;
revoke all on function public.flow_floor_stuck(uuid, uuid, text, text) from public, anon;
grant execute on function public.flow_floor_stuck(uuid, uuid, text, text) to authenticated;

-- ── 8. A new pipeline opens with its cards ──────────────────────────────────
-- Same signature. p may now carry cut_cards / stitch_cards (the cards worked
-- out from the "which pieces get work" rules) and parts (the pieces of one
-- set, for the QC step). Without them a pipeline is made exactly as before.
create or replace function public.flow_create(p jsonb, p_template uuid default null)
returns uuid language plpgsql security invoker set search_path = public as $$
declare
  v_id uuid; v_graph jsonb; v_s jsonb; v_e jsonb; v_map jsonb := '{}'::jsonb; v_step uuid; v_pieces int;
  v_cut jsonb := case when jsonb_typeof(p->'cut_cards') = 'array' then p->'cut_cards' else '[]'::jsonb end;
  v_stitch jsonb := case when jsonb_typeof(p->'stitch_cards') = 'array' then p->'stitch_cards' else '[]'::jsonb end;
  v_parts text[] := array(select upper(btrim(x)) from jsonb_array_elements_text(case when jsonb_typeof(p->'parts') = 'array' then p->'parts' else '[]'::jsonb end) x where btrim(x) <> '');
  v_people jsonb;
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
  return v_id;
end $$;
revoke all on function public.flow_create(jsonb, uuid) from public, anon;
grant execute on function public.flow_create(jsonb, uuid) to authenticated;
