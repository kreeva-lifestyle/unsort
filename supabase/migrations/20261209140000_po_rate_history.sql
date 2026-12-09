-- Purchase Orders — the last three rates of a fabric, for the receive sheet.
--
-- WHY: owner, 9 Dec 2026, on "Receive — PO": "also show graph of last 3
-- price for that particular fabric." The rate is typed (or checked) from the
-- vendor's challan while receiving; seeing what the same fabric cost the last
-- three times shows at once when today's rate is out of line.
--
-- HOW: po_rate_history(p_po_id) answers, for every line of that order, up to
-- three earlier orders that priced the same fabric in the same unit, newest
-- first. "The same fabric" follows the rule the order form already uses
-- (sameFabric in poSkuHistory.ts): a code with a number names one fabric, so
-- the code must match (and, from another vendor, the name must start alike);
-- a code that is only a colour word, or no code, means the fabric is known by
-- its name, in any colour. This vendor's own earlier rates are shown when it
-- has any; otherwise the other vendors' (never mixed). Cancelled orders, and
-- lines cancelled before anything arrived, are left out.
--
-- A read-only function (SECURITY INVOKER: the caller's own read rights
-- apply) and two indexes for its look-ups. No table or column changes.

create index if not exists idx_po_items_code_key on public.purchase_order_items (lower(btrim(coalesce(fabric_code, ''))));
create index if not exists idx_po_items_name_key on public.purchase_order_items (lower(btrim(item_name)));

create or replace function public.po_rate_history(p_po_id uuid)
returns table (po_item_id uuid, rate numeric, po_number int, po_date date, vendor_name text, item_name text, fabric_code text, same_vendor boolean, seq int)
language sql stable security invoker set search_path = public as $$
  with t as (   -- the lines of the order being received
    select i.id, lower(btrim(i.item_name)) as name, regexp_replace(lower(i.item_name), '[^a-z0-9]', '', 'g') as letters,
           lower(btrim(coalesce(i.fabric_code, ''))) as code, lower(btrim(coalesce(i.unit, ''))) as unit,
           o.vendor_id, regexp_replace(lower(o.vendor_name), '[^a-z0-9]', '', 'g') as vendor_letters
      from purchase_order_items i join purchase_orders o on o.id = i.po_id
     where i.po_id = p_po_id
  ), m as (     -- earlier lines of the same fabric: by code when the code has a number, else by name
    select t.id as target, t.letters, t.code, t.unit, t.vendor_id, t.vendor_letters, i.id as line
      from t join purchase_order_items i on lower(btrim(coalesce(i.fabric_code, ''))) = t.code
     where t.code ~ '\d'
    union all
    select t.id, t.letters, t.code, t.unit, t.vendor_id, t.vendor_letters, i.id
      from t join purchase_order_items i on lower(btrim(i.item_name)) = t.name
     where t.code !~ '\d' and t.name <> ''
  ), c as (     -- one row per earlier order that priced it in the same unit
    select distinct on (m.target, o.id)
           m.target, m.code, m.letters, i.rate, o.po_number, coalesce(o.po_date, o.created_at::date) as po_date, o.created_at,
           o.vendor_name, i.item_name, i.fabric_code,
           ((m.vendor_id is not null and o.vendor_id = m.vendor_id)
             or (m.vendor_letters <> '' and regexp_replace(lower(o.vendor_name), '[^a-z0-9]', '', 'g') = m.vendor_letters)) as same_vendor
      from m
      join purchase_order_items i on i.id = m.line
      join purchase_orders o on o.id = i.po_id
     where i.po_id <> p_po_id and o.status <> 'cancelled'
       and i.rate is not null and i.rate > 0
       and lower(btrim(coalesce(i.unit, ''))) = m.unit
       and not (i.cancelled_at is not null and coalesce(i.received_qty, 0) = 0)
     order by m.target, o.id, i.rate desc
  ), k as (     -- a numbered code is one vendor's own range: another vendor's line counts only when its name starts alike
    select c.*, bool_or(c.same_vendor) over (partition by c.target) as has_own
      from c
     where c.same_vendor or c.code !~ '\d'
        or (left(c.letters, 3) <> '' and left(regexp_replace(lower(c.item_name), '[^a-z0-9]', '', 'g'), 3) = left(c.letters, 3))
  ), r as (     -- this vendor's own rates when it has any, else the others'
    select k.*, row_number() over (partition by k.target order by k.po_date desc, k.created_at desc)::int as seq
      from k where k.same_vendor = k.has_own
  )
  select r.target, r.rate, r.po_number, r.po_date, r.vendor_name, r.item_name, r.fabric_code, r.same_vendor, r.seq
    from r where r.seq <= 3
   order by r.target, r.seq
$$;
revoke all on function public.po_rate_history(uuid) from public, anon;
grant execute on function public.po_rate_history(uuid) to authenticated;
