-- Flow: QC receipts and Ready stock lots carry a size.
--
-- Why: owner, 2026-12-07 ("built more smartly, we also know that for that
-- SKU is stitched and have sizes or it is semi-stitch or unstitched"). The
-- master sheet already says, for every SKU, whether it is stitched in sizes
-- (XS, S, M…) or semi-stitched / unstitched (no sizes). For a sized design a
-- whole set is a lehenga and a blouse OF THE SAME SIZE, so counting
-- components without their size called 12 M lehengas and 12 L blouses
-- "12 sets".
--
-- What
--   flow_qc_receipts.size, flow_stock_entries.size — the size of the pieces,
--     in capitals; NULL for a design or a component without sizes (a
--     semi-stitched suit, or the dupatta of a sized lehenga).
--   flow_qc_sets() — counts size by size:
--       * a component that has any receipt with a size is "sized": for each
--         size, the sets are the smallest count among the sized components;
--         its receipts without a size are not counted (the app warns).
--       * a component whose receipts have no size at all is "free size": its
--         total caps the number of sets.
--       * with no sized component the old rule stands (smallest total).
--     Same signature, same grants; the triggers that call it are unchanged.
--   Existing steps with receipts are counted again under the new rule (every
--   receipt so far has no size, so the result is the same).

alter table public.flow_qc_receipts add column size text;
alter table public.flow_stock_entries add column size text;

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
  r as (
    select upper(btrim(component)) as c, nullif(upper(btrim(size)), '') as s, sum(qty) as q
      from flow_qc_receipts where step_id = p_step group by 1, 2
  ),
  sized as (select w.c from want w where exists (select 1 from r where r.c = w.c and r.s is not null)),
  free as (
    select w.c, coalesce((select sum(r.q) from r where r.c = w.c), 0) as q
      from want w where w.c not in (select c from sized)
  ),
  sizes as (select distinct r.s from r where r.s is not null and r.c in (select c from sized)),
  per as (
    select z.s, min(coalesce((select r.q from r where r.c = sc.c and r.s = z.s), 0)) as q
      from sizes z cross join sized sc group by z.s
  )
  select case
    when not exists (select 1 from want) then 0
    when exists (select 1 from sized) then
      least((select coalesce(sum(q), 0) from per), coalesce((select min(q) from free), (select coalesce(sum(q), 0) from per)))
    else coalesce((select min(q) from free), 0)
  end
$function$;
