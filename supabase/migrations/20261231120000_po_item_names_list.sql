-- Purchase Orders — the fabric / item name box can list every name used before, not only the last 20.
--
-- WHY (owner, 31 Dec 2026: "On every 2 letter type show the list names. In JW, PO, Cash challan")
--   The PO form's fabric / item name box gets a suggestion list that opens once 2 letters are typed.
--   Its names come from po_recent_item_names, which the one-tap chips already call with p_limit 5, but
--   the function capped p_limit at 20: with 34 fabric names in use, older ones would never be offered.
--   The cap is now 300 (as po_fabric_codes); nothing else changes, and the chips still ask for 5.
--   CREATE OR REPLACE keeps the function's grants (authenticated only) and it stays SECURITY INVOKER.
create or replace function public.po_recent_item_names(p_type text default null, p_limit integer default 5)
returns setof text
language sql
stable
set search_path to 'public'
as $function$
  select item_name from (
    select distinct on (lower(btrim(i.item_name))) btrim(i.item_name) as item_name, i.created_at
      from purchase_order_items i join purchase_orders po on po.id = i.po_id
     where (p_type is null or po.po_type = p_type) and btrim(coalesce(i.item_name, '')) <> ''
     order by lower(btrim(i.item_name)), i.created_at desc
  ) s
  order by created_at desc
  limit least(greatest(coalesce(p_limit, 5), 1), 300);
$function$;
