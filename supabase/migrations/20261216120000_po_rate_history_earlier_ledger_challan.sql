-- Purchase Orders and Jobwork — two read-only functions corrected after a
-- review of both modules (owner, 16 Dec 2026: "debug all the flaws and issues
-- with JW and PO module and see if there are any practical issues").
--
-- WHY
--   1. po_rate_history (the "last 3 prices" graph in the Receive box) also
--      counted draft orders and orders raised AFTER the one being received.
--      Opening an older order then showed a newer rate as "earlier", and a
--      draft's typed rate counted as a price paid. It now reads only orders
--      that were placed (not draft, not cancelled) before this one, by PO
--      date and then by when they were made.
--   2. jobworker_ledger: the challan / invoice number typed when goods come
--      back from a jobworker (added 16 Dec 2026) never reached the ledger or
--      its PDF, so a statement could not be checked against the jobworker's
--      own papers. Send-out and receive rows now carry it in "reference"
--      (payments already used that field for their reference).
--
-- Both stay read-only and keep their signatures and grants; nothing else
-- changes.

create or replace function public.po_rate_history(p_po_id uuid)
returns table (po_item_id uuid, rate numeric, po_number int, po_date date, vendor_name text, item_name text, fabric_code text, same_vendor boolean, seq int)
language sql stable security invoker set search_path = public as $$
  with t as (   -- the lines of the order being received
    select i.id, lower(btrim(i.item_name)) as name, regexp_replace(lower(i.item_name), '[^a-z0-9]', '', 'g') as letters,
           lower(btrim(coalesce(i.fabric_code, ''))) as code, lower(btrim(coalesce(i.unit, ''))) as unit,
           o.vendor_id, regexp_replace(lower(o.vendor_name), '[^a-z0-9]', '', 'g') as vendor_letters,
           coalesce(o.po_date, o.created_at::date) as t_date, o.created_at as t_created
      from purchase_order_items i join purchase_orders o on o.id = i.po_id
     where i.po_id = p_po_id
  ), m as (     -- earlier lines of the same fabric: by code when the code has a number, else by name
    select t.id as target, t.letters, t.code, t.unit, t.vendor_id, t.vendor_letters, t.t_date, t.t_created, i.id as line
      from t join purchase_order_items i on lower(btrim(coalesce(i.fabric_code, ''))) = t.code
     where t.code ~ '\d'
    union all
    select t.id, t.letters, t.code, t.unit, t.vendor_id, t.vendor_letters, t.t_date, t.t_created, i.id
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
     where i.po_id <> p_po_id and o.status not in ('cancelled', 'draft')
       and (coalesce(o.po_date, o.created_at::date), o.created_at) < (m.t_date, m.t_created)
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

create or replace function public.jobworker_ledger(p_worker_key text, p_from date default null::date, p_to date default null::date)
 returns jsonb
 language sql
 stable
 set search_path to 'public'
as $function$
  with jobs as (
    select o.* from public.jobwork_orders o
    join public.jobwork_order_worker w on w.order_id = o.id
    where w.worker_key = p_worker_key
  ),
  ent as (
    select e.*, j.rate,
      sum(e.pcs_ok) over (partition by e.order_id order by e.entry_date, e.created_at, e.id) as cum_ok
    from public.jobwork_entries e join jobs j on j.id = e.order_id
  ),
  lines as (
    select l.entry_id,
      jsonb_agg(jsonb_build_object('name', m.name, 'qty', l.qty, 'unit', m.unit) order by m.sort_order, m.name) as materials
    from public.jobwork_entry_lines l
    join public.jobwork_materials m on m.id = l.material_id
    where l.qty > 0 and l.entry_id in (select id from ent)
    group by l.entry_id
  ),
  ev as (
    select coalesce(j.job_date, j.created_at::date) as d, 0 as ord, j.created_at as ts, 'given'::text as kind, j.id as order_id,
      j.pieces as qty, 0::numeric as rejected, 0::numeric as amount, 0::numeric as paid,
      null::jsonb as materials, j.notes as note, null::text as mode, null::text as reference
    from jobs j
    union all
    select e.entry_date, case when e.kind = 'out' then 1 else 2 end, e.created_at, e.kind, e.order_id,
      case when e.kind = 'out' then e.pcs_rework else e.pcs_ok end, e.pcs_rejected,
      case when e.kind = 'in' then round(e.cum_ok * e.rate, 2) - round((e.cum_ok - e.pcs_ok) * e.rate, 2) else 0 end, 0,
      l.materials, e.note, null, e.challan_no
    from ent e left join lines l on l.entry_id = e.id
    union all
    select p.pay_date, 3, p.created_at, 'payment', p.order_id, 0, 0, 0, p.amount, null, p.note, p.mode, p.reference
    from public.jobwork_payments p join jobs j on j.id = p.order_id
  ),
  month_start as (select date_trunc('month', now() at time zone 'Asia/Kolkata')::date as d),
  opening as (select coalesce(sum(amount - paid), 0) as bal from ev where p_from is not null and d < p_from),
  inrange as (select * from ev where (p_from is null or d >= p_from) and (p_to is null or d <= p_to)),
  ordered as (
    select r.*,
      (select bal from opening) + sum(r.amount - r.paid) over (order by r.d, r.ord, r.ts, r.order_id rows unbounded preceding) as balance,
      row_number() over (order by r.d, r.ord, r.ts, r.order_id) as rn
    from inrange r
  )
  select jsonb_build_object(
    'opening', (select bal from opening),
    'work', (select coalesce(sum(amount), 0) from inrange),
    'paid', (select coalesce(sum(paid), 0) from inrange),
    'closing', (select bal from opening) + (select coalesce(sum(amount - paid), 0) from inrange),
    'count', (select count(*) from inrange),
    'month_work', (select coalesce(sum(amount), 0) from ev where d >= (select d from month_start)),
    'month_paid', (select coalesce(sum(paid), 0) from ev where d >= (select d from month_start)),
    'oldest_open', (select min(coalesce(job_date, created_at::date)) from jobs where status = 'open'),
    'jobs', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id, 'jw', s.jw_number, 'sku', s.sku, 'job_type', s.job_type, 'component', s.component, 'unit', s.qty_unit,
        'pieces', s.pieces, 'ok', s.pcs_ok, 'rejected', s.pcs_rejected, 'rework', s.pcs_rework, 'pending', s.pcs_remaining,
        'rate', s.rate, 'bill', s.bill, 'paid', s.paid, 'due', s.due, 'status', s.status, 'job_date', s.job_date,
        'expected_date', s.expected_date, 'last_entry_date', s.last_entry_date, 'out_count', s.out_count)
        order by (s.status = 'open') desc, s.job_date desc nulls last, s.jw_number desc)
      from public.jobwork_order_summary s where s.id in (select id from jobs)), '[]'::jsonb),
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object(
        'd', o.d, 'kind', o.kind, 'order_id', o.order_id, 'jw', j.jw_number, 'sku', j.sku, 'job_type', j.job_type,
        'component', j.component, 'unit', j.qty_unit, 'rate', j.rate, 'status', j.status, 'qty', o.qty,
        'rejected', o.rejected, 'amount', o.amount, 'paid', o.paid, 'balance', o.balance,
        'materials', o.materials, 'note', o.note, 'mode', o.mode, 'reference', o.reference) order by o.rn)
      from ordered o join jobs j on j.id = o.order_id
      where o.rn <= 2000), '[]'::jsonb)
  );
$function$;
