-- Purchase Orders — the last price a vendor was paid for a fabric.
--
-- WHY (owner, 9 Dec 2026): "Lets make PO more smarter. When supplier and
-- fabric matches suggest its old price. Only check for last PO which matches
-- both thing. If user does-not select the suggestion. Then as last price
-- receive in PO summary popup."
--
-- HOW: po_vendor_last_rates(vendor, before-order) lists every fabric (or
-- other item) one vendor has a price for, one row each, as on the LATEST
-- order of that vendor that priced it. The order form reads it once when a
-- vendor is chosen and offers the matching row's rate under a line's rate
-- box (one tap; nothing is filled in by itself). The order's pop-up reads it
-- with p_before_po = that order and shows the last price on a line whose own
-- rate is empty or different.
--   - "The vendor": the same contact; an older order raised on a typed name
--     (no contact) counts when its name is the same on letters and digits.
--     This is isMine() in poSkuHistory.ts.
--   - "The same fabric" is grouped as sameFabric() there does within one
--     vendor: a code with a number names one fabric whatever name was typed
--     with it; a code that is only a colour word, or no code, means the name
--     must match too. Units are kept apart (a rate per meter is not a rate
--     per piece); the screen matches them by their short form ("Meter" = "m").
--   - Only an order that carries a price can answer. Most older orders have
--     none (the rate is often first typed while receiving), so "the last
--     order" here is the last one with a rate on that fabric. Cancelled
--     orders, and lines cancelled before anything arrived, are left out: the
--     same rule as po_rate_history.
--   - p_before_po: only orders raised before that one count (by PO date,
--     then by the time they were raised), so an order's pop-up never shows a
--     "last price" from an order that came after it.
--
-- Read-only, SECURITY INVOKER (the caller's own read rights apply), signed-in
-- users only. No table or column changes; purchase_orders (vendor_id) and
-- purchase_order_items (po_id) are already indexed.

create or replace function public.po_vendor_last_rates(p_vendor_id uuid, p_vendor_name text, p_before_po uuid default null)
returns table (item_name text, fabric_code text, unit text, rate numeric, po_number int, po_date date)
language sql stable security invoker set search_path = public as $$
  with v as (
    select regexp_replace(lower(coalesce(p_vendor_name, '')), '[^a-z0-9]', '', 'g') as letters
  ), x as (     -- the order the answer has to come before
    select coalesce(o.po_date, o.created_at::date) as d, o.created_at as at
      from purchase_orders o where o.id = p_before_po
  ), c as (     -- one row per fabric and unit: the newest order of this vendor that priced it
    select distinct on (k.fabric, k.unit)
           i.item_name, i.fabric_code, i.unit, i.rate, o.po_number,
           coalesce(o.po_date, o.created_at::date) as po_date, o.created_at
      from purchase_order_items i
      join purchase_orders o on o.id = i.po_id
     cross join v
     cross join lateral (
           select case when lower(btrim(coalesce(i.fabric_code, ''))) ~ '\d'
                       then 'c:' || lower(btrim(i.fabric_code))
                       else 'n:' || lower(btrim(i.item_name)) || chr(31) || lower(btrim(coalesce(i.fabric_code, ''))) end as fabric,
                  lower(btrim(coalesce(i.unit, ''))) as unit) k
     where o.status <> 'cancelled'
       and i.rate is not null and i.rate > 0
       and not (i.cancelled_at is not null and coalesce(i.received_qty, 0) = 0)
       and ((p_vendor_id is not null and o.vendor_id = p_vendor_id)
         or ((p_vendor_id is null or o.vendor_id is null) and v.letters <> ''
             and regexp_replace(lower(o.vendor_name), '[^a-z0-9]', '', 'g') = v.letters))
       and (p_before_po is null
         or exists (select 1 from x where (coalesce(o.po_date, o.created_at::date), o.created_at) < (x.d, x.at)))
     order by k.fabric, k.unit, coalesce(o.po_date, o.created_at::date) desc, o.created_at desc, i.rate desc
  )
  select c.item_name, c.fabric_code, c.unit, c.rate, c.po_number, c.po_date
    from c
   order by c.po_date desc, c.created_at desc, c.po_number desc
$$;
revoke all on function public.po_vendor_last_rates(uuid, text, uuid) from public, anon;
grant execute on function public.po_vendor_last_rates(uuid, text, uuid) to authenticated;
