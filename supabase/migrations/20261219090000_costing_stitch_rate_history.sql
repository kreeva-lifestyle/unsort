-- Costing — every change of a component's stitch rate, with its date and time.
--
-- WHY (owner, 19 Dec 2026): "each stitch price, whenever it changes, must be recorded with its date and
-- time", shown on the costing sheet as a graph and a list under the rate (the owner approved that screen
-- the same day). The stitch rate lives inside costing_products.components (jsonb) and a sheet is saved
-- whole (one upsert), so the change is found here, in the database, by comparing each component's rate
-- before and after the save: no screen, old or new, can save a rate without it being recorded.
--
-- costing_stitch_rate_history: one row per change, written only by the trigger below (security definer).
-- Staff can read it; nobody can write or change a row from the app (row level security, no write policy).
-- The sheet's id is kept without a foreign key, so a sheet can still be taken away as today; its history
-- then simply stays unused. Components are matched by name (lower case, trimmed; the n-th of a name with
-- the n-th), so a renamed component starts a fresh history under its new name. Rates are compared as
-- numbers ("0.70" and 0.7 are one rate and record nothing); a blank or 0 is "no rate".
-- The rates on the sheets today become the first entry of each history (is_start), dated now: when they
-- were first typed was never recorded.

create table if not exists public.costing_stitch_rate_history (
  id uuid primary key default gen_random_uuid(),
  costing_product_id uuid not null,
  sku text not null,
  component text not null,
  old_rate numeric,
  new_rate numeric,
  is_start boolean not null default false,
  changed_by uuid default auth.uid(),
  changed_by_name text,
  created_at timestamptz not null default now()
);
comment on table public.costing_stitch_rate_history is
  'One row each time a component''s stitch rate on a costing sheet changes (owner, 19 Dec 2026). Written only by the trigger costing_stitch_rate_log; old_rate null = first set, new_rate null = cleared, is_start = the rate when the history began.';
create index if not exists costing_stitch_rate_history_product_idx
  on public.costing_stitch_rate_history (costing_product_id, created_at);
alter table public.costing_stitch_rate_history enable row level security;
do $do$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'costing_stitch_rate_history' and policyname = 'Staff can read') then
    create policy "Staff can read" on public.costing_stitch_rate_history for select to authenticated using ((select public.app_is_staff()));
  end if;
end $do$;

-- The stitch rate of each component of a sheet, keyed as above.
create or replace function public.costing_stitch_rates(p jsonb)
 returns table (k text, name text, rate numeric)
 language sql
 immutable
 set search_path to 'public'
as $function$
  select lower(btrim(c->>'name')) || '#' || row_number() over (partition by lower(btrim(c->>'name')) order by ord),
         btrim(c->>'name'),
         nullif(case when btrim(coalesce(c->>'stitch_rate', '')) ~ '^[0-9]+(\.[0-9]+)?$' then btrim(c->>'stitch_rate')::numeric end, 0)
    from jsonb_array_elements(case when jsonb_typeof(p) = 'array' then p else '[]'::jsonb end) with ordinality as x(c, ord)
   where btrim(coalesce(c->>'name', '')) <> ''
$function$;

-- After a sheet is saved: one row for each component whose rate is not what it was.
create or replace function public.costing_stitch_rate_log()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  insert into costing_stitch_rate_history (costing_product_id, sku, component, old_rate, new_rate, changed_by, changed_by_name)
  select new.id, new.sku, n.name, o.rate, n.rate, auth.uid(),
         (select nullif(btrim(pr.full_name), '') from profiles pr where pr.id = auth.uid())
    from public.costing_stitch_rates(new.components) n
    left join public.costing_stitch_rates(case when tg_op = 'UPDATE' then old.components else '[]'::jsonb end) o on o.k = n.k
   where n.rate is distinct from o.rate;
  return null;
end $function$;

do $do$
begin
  if not exists (select 1 from pg_trigger where tgname = 'costing_stitch_rate_log' and tgrelid = 'public.costing_products'::regclass) then
    create trigger costing_stitch_rate_log
      after insert or update of components on public.costing_products
      for each row execute function public.costing_stitch_rate_log();
  end if;
end $do$;

-- The rates on the sheets today: the first entry of each history.
insert into public.costing_stitch_rate_history (costing_product_id, sku, component, old_rate, new_rate, is_start, changed_by, changed_by_name)
select p.id, p.sku, r.name, null, r.rate, true, null, null
  from public.costing_products p cross join lateral public.costing_stitch_rates(p.components) r
 where r.rate is not null
   and not exists (select 1 from public.costing_stitch_rate_history h where h.costing_product_id = p.id and h.is_start);
