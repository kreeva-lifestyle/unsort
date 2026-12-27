-- Purchase Orders — a material item's price is compared within its design.
--
-- WHY (owner, 27 Dec 2026): "In PO material the working for comparing rates
-- is different. If material is selected and sku is entered the price should
-- be checked for last PO and item for that particular SKU. Item will auto
-- populate so user will select that."
--
-- Until now every order type compared prices the fabric way: the same
-- VENDOR and the same item, whatever the design. That fits fabric (a
-- numbered code names one fabric of one vendor's range), not material: lace,
-- tassels or latkans are bought for one design, and the price that matters is
-- what that design's item cost last time, whoever supplied it. Two designs'
-- "Tassels" can cost 36 and 144 a dozen; compared by name alone, one looked
-- like a mistake next to the other.
--
-- WHAT
--   1. po_sku_last_rates(designs, before-order), new: for each design asked
--      for, every material item that has a price, one row per item and unit,
--      as on the LATEST material order of that design that priced it, from
--      any vendor (its name comes with it, so the screen can say where the
--      price is from). The order form offers the matching row's rate under a
--      material line's rate box (one tap; nothing is filled in by itself);
--      the order's pop-up asks with p_before_po = that order and notes the
--      last price on a line whose own rate is empty or different. Fabric and
--      job work orders keep po_vendor_last_rates, unchanged.
--   2. po_rate_history (the "last 3 prices" graph in the Receive box): a
--      material line's earlier prices are now its design's item on earlier
--      material orders, from any vendor, newest first. Fabric and job work
--      lines are matched exactly as before.
--
-- The rules both follow:
--   - "The design": the SKU on letters and digits only ("drs 230" =
--     "DRS-230" = "DRS230"), as po_sku_history matches it.
--   - "The item": the name on letters and digits only, case ignored
--     ("Mustard-latkan" = "mustard latkan"). Units are kept apart (a rate
--     per piece is not a rate per dozen).
--   - Only material orders that were placed count (not draft, not
--     cancelled), and only a line that carries a price; a line cancelled
--     before anything arrived is left out — po_rate_history's rule since
--     16 Dec 2026.
--   - p_before_po / the order being received: only orders raised before it
--     count (by PO date, then by the time they were raised).
--   - po_sku_last_rates reads at most 40 designs per call: a form never
--     carries more.
--
-- Both are read-only and SECURITY INVOKER (the caller's own read rights
-- apply), signed-in users only; po_rate_history keeps its signature and
-- grants. No table or column changes. No index is added: material lines are
-- a few of the few hundred order lines, and a SKU compared on letters and
-- digits cannot use a plain index anyway (po_sku_history reads the same way).

create or replace function public.po_sku_last_rates(p_skus text[], p_before_po uuid default null)
returns table (sku_key text, item_name text, unit text, rate numeric, po_number int, po_date date, vendor_name text)
language sql stable security invoker set search_path = public as $$
  with k as (   -- the designs asked for, on letters and digits only
    select distinct regexp_replace(upper(coalesce(u.s, '')), '[^A-Z0-9]', '', 'g') as sku_key
      from unnest(coalesce(p_skus, '{}'::text[])) with ordinality as u(s, n)
     where u.n <= 40
  ), x as (     -- the order the answer has to come before
    select coalesce(o.po_date, o.created_at::date) as d, o.created_at as at
      from purchase_orders o where o.id = p_before_po
  ), c as (     -- one row per design, item and unit: the newest material order that priced it
    select distinct on (z.sk, z.ik, z.uk)
           z.sk as sku_key, i.item_name, nullif(btrim(i.unit), '') as unit, i.rate, o.po_number,
           coalesce(o.po_date, o.created_at::date) as po_date, o.created_at,
           coalesce(v.name, o.vendor_name) as vendor_name
      from purchase_order_items i
      join purchase_orders o on o.id = i.po_id
      left join po_vendors v on v.id = o.vendor_id
     cross join lateral (
           select regexp_replace(upper(coalesce(i.sku, '')), '[^A-Z0-9]', '', 'g') as sk,
                  regexp_replace(lower(coalesce(i.item_name, '')), '[^a-z0-9]', '', 'g') as ik,
                  lower(btrim(coalesce(i.unit, ''))) as uk) z
     where o.po_type = 'material'
       and o.status not in ('cancelled', 'draft')
       and i.rate is not null and i.rate > 0
       and not (i.cancelled_at is not null and coalesce(i.received_qty, 0) = 0)
       and z.ik <> ''
       and z.sk in (select k.sku_key from k where k.sku_key <> '')
       and (p_before_po is null
         or exists (select 1 from x where (coalesce(o.po_date, o.created_at::date), o.created_at) < (x.d, x.at)))
     order by z.sk, z.ik, z.uk, coalesce(o.po_date, o.created_at::date) desc, o.created_at desc, i.rate desc
  )
  select c.sku_key, c.item_name, c.unit, c.rate, c.po_number, c.po_date, c.vendor_name
    from c
   order by c.po_date desc, c.created_at desc, c.po_number desc
$$;

create or replace function public.po_rate_history(p_po_id uuid)
returns table (po_item_id uuid, rate numeric, po_number int, po_date date, vendor_name text, item_name text, fabric_code text, same_vendor boolean, seq int)
language sql stable security invoker set search_path = public as $$
  with t as (   -- the lines of the order being received
    select i.id, lower(btrim(i.item_name)) as name, regexp_replace(lower(i.item_name), '[^a-z0-9]', '', 'g') as letters,
           lower(btrim(coalesce(i.fabric_code, ''))) as code, lower(btrim(coalesce(i.unit, ''))) as unit,
           o.vendor_id, regexp_replace(lower(o.vendor_name), '[^a-z0-9]', '', 'g') as vendor_letters,
           coalesce(o.po_date, o.created_at::date) as t_date, o.created_at as t_created,
           o.po_type = 'material' as mat, regexp_replace(upper(coalesce(i.sku, '')), '[^A-Z0-9]', '', 'g') as sku_key
      from purchase_order_items i join purchase_orders o on o.id = i.po_id
     where i.po_id = p_po_id
  ), m as (     -- earlier lines of the same fabric: by code when the code has a number, else by name
    select t.id as target, t.letters, t.code, t.unit, t.vendor_id, t.vendor_letters, t.t_date, t.t_created, t.mat, i.id as line
      from t join purchase_order_items i on lower(btrim(coalesce(i.fabric_code, ''))) = t.code
     where t.code ~ '\d' and not t.mat
    union all
    select t.id, t.letters, t.code, t.unit, t.vendor_id, t.vendor_letters, t.t_date, t.t_created, t.mat, i.id
      from t join purchase_order_items i on lower(btrim(i.item_name)) = t.name
     where t.code !~ '\d' and t.name <> '' and not t.mat
    union all   -- a material line: the same design and item on earlier material orders, from any vendor
    select t.id, t.letters, t.code, t.unit, t.vendor_id, t.vendor_letters, t.t_date, t.t_created, t.mat, i.id
      from t join purchase_order_items i
        on regexp_replace(upper(coalesce(i.sku, '')), '[^A-Z0-9]', '', 'g') = t.sku_key
       and regexp_replace(lower(i.item_name), '[^a-z0-9]', '', 'g') = t.letters
      join purchase_orders mo on mo.id = i.po_id and mo.po_type = 'material'
     where t.mat and t.sku_key <> '' and t.letters <> ''
  ), c as (     -- one row per earlier order that priced it in the same unit
    select distinct on (m.target, o.id)
           m.target, m.code, m.letters, m.mat, i.rate, o.po_number, coalesce(o.po_date, o.created_at::date) as po_date, o.created_at,
           o.vendor_name, i.item_name, i.fabric_code,
           ((m.vendor_id is not null and o.vendor_id = m.vendor_id)
             or (m.vendor_letters <> '' and regexp_replace(lower(o.vendor_name), '[^a-z0-9]', '', 'g') = m.vendor_letters)) as same_vendor
      from m
      join purchase_order_items i on i.id = m.line
      join purchase_orders o on o.id = i.po_id
     where i.po_id <> p_po_id and o.status not in ('cancelled', 'draft')
       and (coalesce(o.po_date, o.created_at::date), o.created_at) < (m.t_date, m.t_created)
       and i.rate is not null and i.rate > 0
       and lower(btrim(coalesce(i.unit, ''))) = m.unit
       and not (i.cancelled_at is not null and coalesce(i.received_qty, 0) = 0)
     order by m.target, o.id, i.rate desc
  ), k as (     -- a numbered code is one vendor's own range: another vendor's line counts only when its name starts alike
    select c.*, bool_or(c.same_vendor) over (partition by c.target) as has_own
      from c
     where c.mat or c.same_vendor or c.code !~ '\d'
        or (left(c.letters, 3) <> '' and left(regexp_replace(lower(c.item_name), '[^a-z0-9]', '', 'g'), 3) = left(c.letters, 3))
  ), r as (     -- this vendor's own rates when it has any, else the others' (a material line: everyone's, newest first)
    select k.*, row_number() over (partition by k.target order by k.po_date desc, k.created_at desc)::int as seq
      from k where k.mat or k.same_vendor = k.has_own
  )
  select r.target, r.rate, r.po_number, r.po_date, r.vendor_name, r.item_name, r.fabric_code, r.same_vendor, r.seq
    from r where r.seq <= 3
   order by r.target, r.seq
$$;

revoke all on function public.po_sku_last_rates(text[], uuid) from public, anon;
grant execute on function public.po_sku_last_rates(text[], uuid) to authenticated;
