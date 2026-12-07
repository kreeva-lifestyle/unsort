-- Flow: the QC step counts whole sets, component by component.
--
-- Why: owner, 2026-12-07. A design such as a lehenga choli is three pieces
-- (lehenga, blouse, dupatta), stitched by different tailors and handed to QC
-- separately. The QC step held one number, so nobody could see that 24
-- lehengas but only 22 blouses had come in, or who had given what. The owner:
-- "the QC dept receives everything of component for a SKU. Whichever
-- component is received the user will enter the component and which tailor
-- gave that also. This way we can keep track of whole set."
--
-- What
--   flow_steps.components   the pieces one set is made of, in capitals
--                           (filled by the app from the master sheet's
--                           INCLUDES for the SKU; editable on the step).
--   flow_qc_receipts        one row each time pieces of one component reach
--                           QC: component, who gave them, quantity, date,
--                           note, who entered it. Added and removed, never
--                           edited, like flow_stock_entries.
--   flow_qc_sets()          whole sets = the smallest total among the set's
--                           components (a set needs one of each). With no
--                           component list on the step, the components that
--                           have been received stand in for it.
--   triggers                the step's "done" is the number of whole sets;
--                           it turns In progress on the first receipt and
--                           Done when the sets reach the plan. A step with
--                           no receipts is left alone.
--
-- Access is the rest of Flow's: active staff (app_is_staff()) read, add and
-- remove. All functions are SECURITY INVOKER, so RLS applies throughout.

alter table public.flow_steps add column components text[] not null default '{}';
comment on column public.flow_steps.components is
  'QC: the pieces one set is made of (capitals). flow_qc_receipts are counted against it; qty_done = whole sets.';

create table public.flow_qc_receipts (
  id uuid primary key default gen_random_uuid(),
  pipeline_id uuid not null references public.flow_pipelines(id) on delete cascade,
  step_id uuid not null references public.flow_steps(id) on delete cascade,
  component text not null check (btrim(component) <> ''),
  giver text,
  qty numeric(14,3) not null check (qty > 0),
  entry_date date not null default ((now() at time zone 'Asia/Kolkata')::date),
  note text,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index flow_qc_receipts_step_idx on public.flow_qc_receipts (step_id, entry_date desc, created_at desc);
create index flow_qc_receipts_pipeline_idx on public.flow_qc_receipts (pipeline_id);

alter table public.flow_qc_receipts enable row level security;
create policy "flow staff read" on public.flow_qc_receipts for select to authenticated using ((select public.app_is_staff()));
create policy "flow staff insert" on public.flow_qc_receipts for insert to authenticated with check ((select public.app_is_staff()));
create policy "flow staff delete" on public.flow_qc_receipts for delete to authenticated using ((select public.app_is_staff()));
revoke all on public.flow_qc_receipts from anon;

create or replace function public.flow_qc_sets(p_step uuid, p_components text[])
returns numeric
language sql
stable
set search_path to 'public'
as $function$
  with want as (
    select distinct upper(btrim(c)) as c
      from unnest(case when cardinality(p_components) > 0 then p_components
                       else (select coalesce(array_agg(distinct component), '{}'::text[]) from flow_qc_receipts where step_id = p_step) end) as c
     where btrim(c) <> ''
  ),
  got as (
    select upper(btrim(component)) as c, sum(qty) as q from flow_qc_receipts where step_id = p_step group by 1
  )
  select coalesce(min(coalesce(g.q, 0)), 0) from want w left join got g on g.c = w.c
$function$;
revoke all on function public.flow_qc_sets(uuid, text[]) from public, anon;
grant execute on function public.flow_qc_sets(uuid, text[]) to authenticated;

-- A receipt added or removed: the step's done becomes the whole sets.
create or replace function public.flow_qc_receipts_sync()
returns trigger
language plpgsql
set search_path to 'public'
as $function$
declare
  v_step uuid := coalesce(new.step_id, old.step_id);
  v_sets numeric;
begin
  select flow_qc_sets(s.id, s.components) into v_sets from flow_steps s where s.id = v_step;
  if not found then return null; end if;
  update flow_steps s set
    qty_done = v_sets,
    status = case
      when s.qty_planned is not null and s.qty_planned > 0 and v_sets >= s.qty_planned then 'done'
      when s.status = 'planned' and exists (select 1 from flow_qc_receipts r where r.step_id = v_step) then 'active'
      when s.status = 'done' and s.qty_planned is not null and v_sets < s.qty_planned then 'active'
      else s.status end,
    updated_at = now()
  where s.id = v_step;
  return null;
end;
$function$;

create trigger flow_qc_receipts_sync
  after insert or delete on public.flow_qc_receipts
  for each row execute function public.flow_qc_receipts_sync();

-- The set's component list changed on a step that already has receipts:
-- count the sets again against the new list.
create or replace function public.flow_step_components_sync()
returns trigger
language plpgsql
set search_path to 'public'
as $function$
begin
  if exists (select 1 from flow_qc_receipts where step_id = new.id) then
    new.qty_done := flow_qc_sets(new.id, new.components);
    if new.qty_planned is not null and new.qty_planned > 0 then
      if new.qty_done >= new.qty_planned then new.status := 'done';
      elsif new.status = 'done' then new.status := 'active';
      end if;
    end if;
  end if;
  return new;
end;
$function$;

create trigger flow_step_components_sync
  before update of components on public.flow_steps
  for each row when (new.components is distinct from old.components)
  execute function public.flow_step_components_sync();
