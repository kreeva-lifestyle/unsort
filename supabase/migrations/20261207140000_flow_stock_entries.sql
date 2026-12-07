-- Flow: a history of what reached Ready stock, and when.
--
-- Why: owner, 2026-12-07. A Ready stock step held one number ("10 of 24"),
-- typed over each time more pieces came in, so nobody could say when the
-- stock arrived or in how many lots. The owner asked for the history, and
-- for a note of it that can be shared with the warehouse.
--
-- What: flow_stock_entries — one row for each lot put into ready stock
-- (date, quantity, a note such as the size split, who entered it). Rows are
-- added and removed, never edited: a wrong entry is removed and entered
-- again, so the history stays a plain record.
--
-- The step's own "done" follows the entries (trigger below): it is their
-- total, and the step turns In progress on the first lot and Done when the
-- total reaches what was planned. A step with no entries is left alone, so
-- steps filled in before this change keep their typed number.
--
-- Access is the same as the rest of Flow: active staff (app_is_staff())
-- read, add and remove. The trigger function is SECURITY INVOKER, so the
-- update of flow_steps it makes goes through that table's own policies.

create table public.flow_stock_entries (
  id uuid primary key default gen_random_uuid(),
  pipeline_id uuid not null references public.flow_pipelines(id) on delete cascade,
  step_id uuid not null references public.flow_steps(id) on delete cascade,
  entry_date date not null default ((now() at time zone 'Asia/Kolkata')::date),
  qty numeric(14,3) not null check (qty > 0),
  note text,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index flow_stock_entries_step_idx on public.flow_stock_entries (step_id, entry_date desc, created_at desc);
create index flow_stock_entries_pipeline_idx on public.flow_stock_entries (pipeline_id);

alter table public.flow_stock_entries enable row level security;
create policy "flow staff read" on public.flow_stock_entries for select to authenticated using ((select public.app_is_staff()));
create policy "flow staff insert" on public.flow_stock_entries for insert to authenticated with check ((select public.app_is_staff()));
create policy "flow staff delete" on public.flow_stock_entries for delete to authenticated using ((select public.app_is_staff()));
revoke all on public.flow_stock_entries from anon;

create or replace function public.flow_stock_entries_sync()
returns trigger
language plpgsql
set search_path to 'public'
as $function$
declare
  v_step uuid := coalesce(new.step_id, old.step_id);
  v_sum numeric;
begin
  select coalesce(sum(qty), 0) into v_sum from flow_stock_entries where step_id = v_step;
  update flow_steps s set
    qty_done = v_sum,
    status = case
      when s.qty_planned is not null and s.qty_planned > 0 and v_sum >= s.qty_planned then 'done'
      when v_sum > 0 and s.status = 'planned' then 'active'
      -- a removed entry takes a finished step back to In progress
      when s.status = 'done' and s.qty_planned is not null and v_sum < s.qty_planned then 'active'
      else s.status end,
    updated_at = now()
  where s.id = v_step;
  return null;
end;
$function$;

create trigger flow_stock_entries_sync
  after insert or delete on public.flow_stock_entries
  for each row execute function public.flow_stock_entries_sync();
