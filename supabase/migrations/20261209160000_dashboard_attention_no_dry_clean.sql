-- Dashboard: what needs attention, and the end of the dry clean status.
--
-- WHY (owner, 9 Dec 2026)
--   "Remove dry clean status from inventory not needed anymore. Remove from
--   dashboard also, remove pending handover from dashboard. Instead show flow
--   step stuck, show PO, JW delay."
--
-- WHAT
--   1. inventory_items: a new rule refuses the status 'dry_clean'. No item has
--      it today (0 of 163). The two older rules that still list it are left
--      as they are: taking a rule away needs the owner at the database
--      prompt, and this one already closes the status. They are tidied with
--      the other leftovers (TASK.md), as is the old VIEW that shares this
--      function's name (dashboard_summary, with a dry_clean_count column):
--      nothing in the app reads it.
--   2. dashboard_summary (same three arguments, still one round trip, still
--      SECURITY INVOKER so each user gets only the rows RLS lets them read):
--      - no longer works out the dry clean list, the pending handovers or
--        the disputed count. The three fields stay in the answer, empty, so
--        a tab still on the build before this one does not break; they can
--        go the next time this function is changed.
--      - flowStuck: the steps marked Stuck in a pipeline that is planning or
--        running, oldest first.
--      - poLate: open purchase orders past their due date. The rule is the
--        one the Purchase Orders screen uses (poDue.ts): the expected date,
--        or, when none was given, the PO date + 5 days (owner's rule since
--        27 Nov 2026). KEEP THE 5 IN STEP with ASSUMED_LEAD_DAYS there.
--      - jwLate: job work past its "Expected back" date with pieces still
--        out. The rule is the Jobwork screen's (jobworkModel.isOverdue): a
--        job with no date is never overdue there, so here it is counted
--        apart (noDate, and the longest such job has been out).
--      Days are counted on the India date.
--   3. An index for the Stuck list.

alter table public.inventory_items
  add constraint inventory_items_no_dry_clean check (status is distinct from 'dry_clean');

create index if not exists flow_steps_blocked_idx on public.flow_steps (pipeline_id) where status = 'blocked';

create or replace function public.dashboard_summary(p_month_start date, p_today timestamp with time zone, p_week_ago timestamp with time zone)
returns jsonb
language sql
stable
set search_path to 'public'
as $function$
with ch as (
  select total, amount_paid, status, is_return, customer_name, created_at, payment_date
  from cash_challans where status <> 'voided'
),
paid_month as (
  select * from ch
  where status in ('paid','partial') and payment_date is not null and payment_date >= p_month_start
),
pays_month as (
  select c.is_return, (case when p.is_reversal then -1 else 1 end) * coalesce(p.amount, 0) as amt
  from cash_challan_payments p
  join cash_challans c on c.id = p.challan_id
  where c.status <> 'voided'
    and p.payment_mode not in ('Return Credit', 'Write-off')
    and p.payment_date >= p_month_start
),
hand as (
  select amount, status, date from cash_handovers
),
inv as (select status from inventory_items),
d as (select (now() at time zone 'Asia/Kolkata')::date as today),
po as (
  select o.po_number, o.vendor_name, (o.expected_date is null) as assumed,
         d.today - coalesce(o.expected_date, coalesce(o.po_date, (o.created_at at time zone 'UTC')::date) + 5) as late
  from purchase_orders o, d
  where o.status in ('approved', 'sent', 'partially_received')
),
jw as (
  select j.jw_number, j.vendor_name, j.expected_date,
         d.today - coalesce(j.job_date, (j.created_at at time zone 'UTC')::date) as out_days,
         case when j.expected_date is not null then d.today - j.expected_date end as late
  from jobwork_order_summary j, d
  where j.status = 'open' and j.pcs_remaining > 0
),
stuck as (
  select p.flow_number, coalesce(nullif(btrim(p.sku), ''), p.title) as code,
         coalesce(nullif(btrim(s.title), ''), initcap(s.kind)) as step, s.stuck_reason, s.stuck_by,
         floor(extract(epoch from (now() - coalesce(s.stuck_at, s.updated_at))) / 86400) as days,
         coalesce(s.stuck_at, s.updated_at) as since
  from flow_steps s join flow_pipelines p on p.id = s.pipeline_id
  where s.status = 'blocked' and p.status in ('planning', 'running')
)
select jsonb_build_object(
  'scans', (select count(*) from packtime_scans where scanned_at >= p_today),
  'monthRev', round(coalesce((select sum(case when is_return then -1 else 1 end * coalesce(total,0)) from paid_month), 0)),
  'unsorted', (select count(*) from inv where status = 'unsorted'),
  'opening', coalesce((select opening_balance from cash_book_balances where date = p_month_start), 0),
  'cashSales', coalesce((select sum(amt) from pays_month where not is_return), 0),
  'cashReturns', coalesce((select sum(amt) from pays_month where is_return), 0),
  'totalExp', coalesce((select sum(amount) from cash_expenses where date >= p_month_start), 0),
  'confirmedHandMonth', coalesce((select sum(amount) from hand where status = 'confirmed' and date >= p_month_start), 0),
  'handoverTotal', round(coalesce((select sum(amount) from hand where status = 'confirmed'), 0)),
  'invBreakdown', coalesce((select jsonb_object_agg(status, n) from (select status, count(*) n from inv group by status) b), '{}'::jsonb),
  'overdue', coalesce((select jsonb_agg(jsonb_build_object(
      'name', customer_name,
      'amount', coalesce(total,0) - coalesce(amount_paid,0),
      'days', floor(extract(epoch from (now() - created_at)) / 86400)))
    from ch where not is_return and status in ('unpaid','partial') and created_at < now() - interval '7 days'), '[]'::jsonb),
  'flowStuck', jsonb_build_object(
    'count', (select count(*) from stuck),
    'top', coalesce((select jsonb_agg(jsonb_build_object(
        'number', flow_number, 'code', code, 'step', step, 'reason', stuck_reason, 'by', stuck_by, 'days', days) order by since)
      from (select * from stuck order by since limit 3) t), '[]'::jsonb)),
  'poLate', jsonb_build_object(
    'count', (select count(*) from po where late > 0),
    'open', (select count(*) from po),
    'top', coalesce((select jsonb_agg(jsonb_build_object(
        'number', po_number, 'vendor', vendor_name, 'days', late, 'assumed', assumed) order by late desc, po_number)
      from (select * from po where late > 0 order by late desc, po_number limit 3) t), '[]'::jsonb)),
  'jwLate', jsonb_build_object(
    'count', (select count(*) from jw where late > 0),
    'open', (select count(*) from jw),
    'noDate', (select count(*) from jw where expected_date is null),
    'longestOut', coalesce((select max(out_days) from jw where expected_date is null), 0),
    'top', coalesce((select jsonb_agg(jsonb_build_object(
        'number', jw_number, 'vendor', vendor_name, 'days', late) order by late desc, jw_number)
      from (select * from jw where late > 0 order by late desc, jw_number limit 3) t), '[]'::jsonb)),
  'dryClean', '[]'::jsonb,
  'pendingHandovers', '[]'::jsonb,
  'disputedCount', 0,
  'topCustomers', coalesce((select jsonb_agg(jsonb_build_object('name', customer_name, 'outstanding', outstanding) order by outstanding desc)
    from (select customer_name, sum(coalesce(total,0) - coalesce(amount_paid,0)) as outstanding
          from ch where not is_return and status in ('unpaid','partial')
          group by customer_name order by 2 desc limit 5) t), '[]'::jsonb),
  'scanTrend', (select jsonb_agg(jsonb_build_object('date', (d::date)::text, 'count', coalesce(n, 0)) order by d)
    from generate_series(((now() at time zone 'UTC')::date - 6), (now() at time zone 'UTC')::date, '1 day') d
    left join (select (scanned_at at time zone 'UTC')::date sd, count(*) n
               from packtime_scans where scanned_at >= p_week_ago group by 1) s on s.sd = d::date),
  'revTrend', (select jsonb_agg(jsonb_build_object('date', (d::date)::text, 'amount', round(coalesce(amt, 0))) order by d)
    from generate_series(((now() at time zone 'UTC')::date - 29), (now() at time zone 'UTC')::date, '1 day') d
    left join (select payment_date pd, sum(case when is_return then -1 else 1 end * coalesce(amount_paid,0)) amt
               from ch where payment_date is not null and status in ('paid','partial') group by 1) r on r.pd = d::date)
)
$function$;
