-- Inventory — a quantity on each line.
--
-- WHY (owner, 29 Dec 2026, with a screenshot of five DRS147 lines whose notes
-- said "Total pcs----2"): "why cant we enter qty in inventory as you can see
-- user had to write qty in notes. Introduce qty remove that notes and enter
-- those qty."
--
-- WHAT
--   1. inventory_items.quantity: how many identical pieces the line holds
--      (same design, size, status, missing or damaged parts, tags, location).
--      1 for every line saved so far; a line holds 1 to 9,999.
--   2. The lines whose note is nothing but a piece count ("Total pcs----2",
--      "Total pc----2", "total pcs---2", "Total pcs----3": four lines on
--      29 Dec 2026) take that count as their quantity, and that note is
--      cleared. Any other note is left as it is.
--   3. split_inventory_item(line, n) moves n pieces off a line into a new line
--      of their own: a new unique ID, and the same design, size, status,
--      parts, tags, location, notes and age. SECURITY INVOKER, so only people
--      who may change inventory (operators and above, by RLS) can use it.
--   4. Using a spare part (complete_item_with_extra) or pairing
--      (complete_inventory_pair) completes ONE piece. On a line of several
--      pieces that piece is split off first and the rest of the line stays
--      unsorted; before, the whole line would have been marked completed.
--      Reverting such a piece later leaves it as its own line of 1.
--   5. dashboard_summary counts pieces (the sum of quantity), not lines.
--      Body otherwise exactly as in 20261209160000.

alter table public.inventory_items
  add column if not exists quantity integer not null default 1;

alter table public.inventory_items
  add constraint inventory_items_quantity_range check (quantity between 1 and 9999);

comment on column public.inventory_items.quantity is
  'How many identical pieces this line holds (same design, size, status, parts, tags, location). Owner, 29 Dec 2026.';

-- 2. Piece counts written in notes move into quantity; only a note that is
--    nothing but the count is cleared.
update public.inventory_items
   set quantity = (regexp_match(notes, '(\d+)\s*$'))[1]::integer,
       notes = '',
       updated_at = now()
 where notes ~* '^\s*total\s*pcs?\s*-*\s*\d{1,4}\s*$'
   and (regexp_match(notes, '(\d+)\s*$'))[1]::integer between 1 and 9999;

-- 3. Move n pieces off a line into a new line of their own.
create or replace function public.split_inventory_item(p_item_id uuid, p_qty integer default 1)
returns uuid
language plpgsql
security invoker
set search_path = public
as $function$
declare
  v_item public.inventory_items%rowtype;
  v_new uuid;
begin
  select * into v_item from public.inventory_items where id = p_item_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'That inventory line no longer exists';
  end if;
  if p_qty is null or p_qty < 1 or p_qty >= v_item.quantity then
    raise exception using errcode = '22023',
      message = format('Only 1 to %s of the %s pieces on this line can be moved', greatest(v_item.quantity - 1, 0), v_item.quantity);
  end if;
  update public.inventory_items set quantity = quantity - p_qty, updated_at = now() where id = p_item_id;
  insert into public.inventory_items (product_id, batch_number, serial_number, status, damage_type, damage_description,
      damage_severity, location, notes, reported_by, created_at, updated_at, order_id, marketplace, ticket_id, link, size,
      status_changed_at, manufacturer, quantity)
  values (v_item.product_id,
      'UNS-' || to_char(now() at time zone 'Asia/Kolkata', 'DDMMYY') || '-' || lpad((floor(random() * 9999) + 1)::integer::text, 4, '0'),
      v_item.serial_number, v_item.status, v_item.damage_type, v_item.damage_description,
      v_item.damage_severity, v_item.location, v_item.notes, v_item.reported_by, v_item.created_at, now(), v_item.order_id,
      v_item.marketplace, v_item.ticket_id, v_item.link, v_item.size,
      v_item.status_changed_at, v_item.manufacturer, p_qty)
  returning id into v_new;
  -- The insert trigger listed every part as missing: copy the line's real state.
  update public.item_components n
     set status = o.status, notes = o.notes, updated_at = now()
    from public.item_components o
   where n.inventory_item_id = v_new and o.inventory_item_id = p_item_id and o.component_id = n.component_id;
  insert into public.item_tags (inventory_item_id, tag_id)
  select v_new, t.tag_id from public.item_tags t where t.inventory_item_id = p_item_id
  on conflict do nothing;
  return v_new;
end
$function$;

revoke all on function public.split_inventory_item(uuid, integer) from public, anon;
grant execute on function public.split_inventory_item(uuid, integer) to authenticated;

-- 4a. A spare part completes one piece.
create or replace function public.complete_item_with_extra(p_extra_id uuid, p_item_id uuid, p_reason text default null)
returns jsonb
language plpgsql
set search_path = public
as $function$
DECLARE
  v_extra RECORD;
  v_item RECORD;
  v_user_id uuid := auth.uid();
  v_new_qty integer;
  v_target uuid := p_item_id;
BEGIN
  -- Lock the extra row and read current quantity
  SELECT * INTO v_extra FROM inventory_extras WHERE id = p_extra_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Extra not found';
  END IF;
  IF v_extra.quantity < 1 THEN
    RAISE EXCEPTION 'No quantity available';
  END IF;

  -- Verify target item is still unsorted
  SELECT id, status, quantity INTO v_item FROM inventory_items WHERE id = p_item_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Item not found';
  END IF;
  IF v_item.status <> 'unsorted' THEN
    RAISE EXCEPTION 'Item is not in unsorted state (current: %)', v_item.status;
  END IF;

  -- One spare completes one piece: on a line of several pieces, that piece
  -- leaves the line first and the rest stays unsorted (owner, 29 Dec 2026).
  IF v_item.quantity > 1 THEN
    v_target := split_inventory_item(p_item_id, 1);
  END IF;

  -- Decrement extra
  v_new_qty := v_extra.quantity - 1;
  UPDATE inventory_extras
    SET quantity = v_new_qty, updated_at = NOW()
    WHERE id = p_extra_id;

  -- Mark item complete
  UPDATE inventory_items
    SET status = 'completed', updated_at = NOW()
    WHERE id = v_target;

  -- Fill the missing component for this item
  UPDATE item_components
    SET status = 'present', notes = 'Filled from extras'
    WHERE inventory_item_id = v_target AND component_id = v_extra.component_id;

  -- History
  INSERT INTO inventory_extras_history(
    extra_id, action, quantity_change, quantity_after, related_inventory_item_id, reason, user_id
  ) VALUES (
    p_extra_id, 'used', -1, v_new_qty, v_target, p_reason, v_user_id
  );

  -- Activity log
  INSERT INTO activity_logs(user_id, action, entity_type, entity_id, description)
  VALUES (
    v_user_id, 'complete-via-extra', 'inventory_item', v_target,
    'Completed using extra ' || COALESCE(v_extra.component_name, '') || ' (SKU: ' || COALESCE(v_extra.sku, '') || ')'
  );

  RETURN jsonb_build_object('ok', true, 'new_quantity', v_new_qty, 'item_id', v_target);
END;
$function$;

-- 4b. Pairing joins one piece from each line.
create or replace function public.complete_inventory_pair(p_a uuid, p_b uuid)
returns void
language plpgsql
set search_path = public
as $function$
declare
  v_a uuid := p_a;
  v_b uuid := p_b;
  v_qa integer;
  v_qb integer;
begin
  if p_a = p_b then
    raise exception using errcode = '22023', message = 'A line cannot be paired with itself';
  end if;
  select quantity into v_qa from inventory_items where id = p_a for update;
  select quantity into v_qb from inventory_items where id = p_b for update;
  -- Pairing joins ONE piece from each line: on a line of several pieces that
  -- piece leaves the line first and the rest stays as it was (owner, 29 Dec 2026).
  if v_qa > 1 then v_a := split_inventory_item(p_a, 1); end if;
  if v_qb > 1 then v_b := split_inventory_item(p_b, 1); end if;
  update inventory_items set status = 'completed', paired_with = v_b where id = v_a;
  update inventory_items set status = 'completed', paired_with = v_a where id = v_b;
end
$function$;

-- 5. The dashboard counts pieces.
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
inv as (select status, quantity from inventory_items),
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
  'unsorted', (select coalesce(sum(quantity), 0) from inv where status = 'unsorted'),
  'opening', coalesce((select opening_balance from cash_book_balances where date = p_month_start), 0),
  'cashSales', coalesce((select sum(amt) from pays_month where not is_return), 0),
  'cashReturns', coalesce((select sum(amt) from pays_month where is_return), 0),
  'totalExp', coalesce((select sum(amount) from cash_expenses where date >= p_month_start), 0),
  'confirmedHandMonth', coalesce((select sum(amount) from hand where status = 'confirmed' and date >= p_month_start), 0),
  'handoverTotal', round(coalesce((select sum(amount) from hand where status = 'confirmed'), 0)),
  'invBreakdown', coalesce((select jsonb_object_agg(status, n) from (select status, sum(quantity) n from inv group by status) b), '{}'::jsonb),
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
