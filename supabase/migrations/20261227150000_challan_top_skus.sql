-- Cash Challan analytics — the top 10 SKUs of the period, sizes added together.
--
-- WHY (owner, 27 Dec 2026): "In cash challan analytics show which are the top
-- 10 sku for the given period. Ignore size." Challan lines carry the size on
-- the SKU ("DRS177-XS", "CDRS204-M", "LW9216-XXL"), so one design is spread
-- over five or six lines. This groups a design across its sizes: the size
-- suffix (-XS, -S, -M, -L, -XL, -XXL, -3XL, -FREE…) is taken off, case and
-- punctuation never count ("drs236" = "DRS236", "MLC-75" = "MLC75"), and the
-- sizes are kept as a breakdown under each design.
--
-- Same rules as the analytics figures above it (challan_analytics): challans
-- created in the period, voided ones left out, a return's pieces and value
-- subtract. Value is the line total after its own discount (a bill-level
-- discount or round-off is not spread over lines). Two lists of ten come back
-- — by pieces and by value — so the screen switches without another call.
-- SECURITY INVOKER: RLS applies as for the challans themselves.

create or replace function public.challan_top_skus(p_from timestamptz, p_to timestamptz)
returns jsonb
language sql
stable
set search_path to 'public'
as $function$
  with lines as (
    select btrim(i.sku) as raw,
           upper(substring(btrim(i.sku) from '(?i)[-_ /]+(XXXL|XXL|XL|XS|S|M|L|[2-6]XL|FREE|FS)$')) as size,
           case when c.is_return then -i.quantity else i.quantity end as pcs,
           case when c.is_return then -coalesce(i.total, 0) else coalesce(i.total, 0) end as value
      from cash_challan_items i join cash_challans c on c.id = i.challan_id
     where c.created_at >= p_from and c.created_at <= p_to and c.status <> 'voided'
       and nullif(btrim(i.sku), '') is not null
  ), keyed as (
    select upper(regexp_replace(raw, '(?i)[-_ /]+(XXXL|XXL|XL|XS|S|M|L|[2-6]XL|FREE|FS)$', '')) as design, size, pcs, value from lines
  ), named as (
    select regexp_replace(design, '[^A-Z0-9]', '', 'g') as k, design, size, pcs, value from keyed
  ), per as (
    select k, mode() within group (order by design) as sku, sum(pcs) as pcs, sum(value) as value from named group by k
  ), sizes as (
    select k, jsonb_agg(jsonb_build_object('size', size, 'pcs', pcs) order by pcs desc, size) as sizes
      from (select k, size, sum(pcs) as pcs from named where size is not null group by k, size having sum(pcs) <> 0) s group by k
  ), rows as (
    select p.sku, p.pcs, round(p.value, 2) as value, coalesce(s.sizes, '[]'::jsonb) as sizes
      from per p left join sizes s on s.k = p.k where p.pcs > 0 or p.value > 0
  )
  select jsonb_build_object(
    'by_pcs',   (select coalesce(jsonb_agg(to_jsonb(t) order by t.pcs desc, t.value desc), '[]'::jsonb) from (select * from rows order by pcs desc, value desc limit 10) t),
    'by_value', (select coalesce(jsonb_agg(to_jsonb(t) order by t.value desc, t.pcs desc), '[]'::jsonb) from (select * from rows order by value desc, pcs desc limit 10) t),
    'sku_count', (select count(*) from rows),
    'total_pcs', (select coalesce(sum(pcs), 0) from rows),
    'total_value', (select coalesce(round(sum(value), 2), 0) from rows)
  );
$function$;

revoke all on function public.challan_top_skus(timestamptz, timestamptz) from public, anon;
grant execute on function public.challan_top_skus(timestamptz, timestamptz) to authenticated;
