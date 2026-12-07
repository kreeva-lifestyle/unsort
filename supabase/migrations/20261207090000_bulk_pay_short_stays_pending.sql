-- Bulk Pay: a short payment stays PENDING on the last bill — no write-off.
--
-- Why: owner, 2026-12-07. A customer owed ₹6,030 on three challans and paid
-- ₹6,000. Bulk Pay could only save that by ticking "mark all FULLY paid
-- anyway", which booked the ₹30 as a 'Write-off' and took it off the dues.
-- The owner does not want to forgive it: "why can't we show ₹30 on the last
-- bill as pending and show status as partial paid?"
--
-- What changes
--   pay_challan_batch: the sales are taken oldest first (challan number) and
--     paid as far as the return credit and the money received reach. The bill
--     the money runs out on becomes 'partial' with the rest still due; a bill
--     it does not reach at all is left untouched (returned as `untouched`).
--     Nothing is written off any more — the 'Write-off' leg is gone (old
--     write-off rows stay as they are and are still reversed by unpay / undo).
--     Same signature, same grants. Result rows gain `pending`.
--   undo_challan_batch: a bill this batch left 'partial' can be undone like a
--     paid one (it used to be skipped as "changed since the batch"). The
--     rule that nothing may have touched its payments since still holds.
--
-- Money received above the dues is ignored, as before. Refund batches are
-- unchanged.

create or replace function public.pay_challan_batch(
  p_ids uuid[],
  p_mode text,
  p_date date,
  p_batch_id text,
  p_note text default null,
  p_refund boolean default false,
  p_extra jsonb default null,
  p_return_ids uuid[] default null,
  p_received numeric default null
)
returns jsonb
language plpgsql
set search_path to 'public'
as $function$
declare
  v_id uuid;
  v_c record;
  v_outstanding numeric;
  v_ledger numeric;
  v_remaining numeric;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_results jsonb := '[]'::jsonb;
  v_has_sales boolean := p_ids is not null and array_length(p_ids, 1) is not null;
  v_has_returns boolean := p_return_ids is not null and array_length(p_return_ids, 1) is not null;
  -- Short payment: the sales oldest first, and the money still to hand out
  -- (null = every bill is paid in full).
  v_sale_ids uuid[];
  v_money numeric;
  v_pay numeric;
  v_short numeric;
  v_applied numeric;
  -- The returns' credit pool, in the order given.
  v_ret_ids uuid[] := '{}';
  v_ret_nums int[] := '{}';
  v_ret_left numeric[] := '{}';
  v_ret_used numeric[] := '{}';
  v_ret_paid numeric[] := '{}';
  v_k int;
  v_x numeric;
  v_cash numeric;
  v_cust text;
  v_key text;
  v_refund numeric;
  v_left_total numeric;
begin
  if auth.uid() is null then raise exception 'Sign in to record payments'; end if;
  if coalesce(btrim(p_mode), '') = '' then raise exception 'Pick a payment mode' using errcode = '23514'; end if;
  if p_mode in ('Return Credit', 'Write-off') then raise exception '% is reserved for the ledger''s own entries', p_mode using errcode = '23514'; end if;
  if p_date is null then raise exception 'Pick a payment date' using errcode = '23514'; end if;
  if p_date > v_today then raise exception 'Payment date cannot be in the future' using errcode = '23514'; end if;
  if coalesce(btrim(p_batch_id), '') = '' then raise exception 'Batch id is required' using errcode = '23514'; end if;
  if not v_has_sales and not v_has_returns then raise exception 'Nothing to pay' using errcode = '23514'; end if;
  if p_received is not null and p_received < 0 then raise exception 'Amount received cannot be negative' using errcode = '23514'; end if;
  -- Refuse before any write when the whole batch would land in a sealed period.
  if v_has_returns then perform challan_check_handover_open(p_date); end if;

  perform set_config('app.challan_rpc', 'on', true);

  if not coalesce(p_refund, false) and p_received is not null then v_money := round(p_received, 2); end if;
  -- Oldest bill first, so whatever is short stays on the newest one.
  select coalesce(array_agg(x.id order by c.challan_number nulls last, x.ord), '{}'::uuid[]) into v_sale_ids
    from unnest(coalesce(p_ids, '{}'::uuid[])) with ordinality as x(id, ord)
    left join cash_challans c on c.id = x.id;

  -- 1. Returns first: lock each one and pool its unused credit. A return
  --    belongs to its customer, so every return (and, below, every sale)
  --    in a batch that nets returns must be the same customer's.
  foreach v_id in array coalesce(p_return_ids, '{}'::uuid[]) loop
    if v_id = any(v_ret_ids) then raise exception 'A return is listed twice in this batch' using errcode = '23514'; end if;
    select id, challan_number, status, is_return, total, coalesce(amount_paid, 0) as amount_paid, customer_id, customer_name
      into v_c from cash_challans where id = v_id for update;
    if not found then raise exception 'Return not found'; end if;
    if v_c.is_return is distinct from true then raise exception 'Challan #% is not a return', v_c.challan_number using errcode = '23514'; end if;
    if v_c.status = 'voided' then raise exception 'Return #% is voided', v_c.challan_number using errcode = '23514'; end if;
    v_remaining := round(v_c.total - v_c.amount_paid, 2);
    if v_remaining <= 0 then raise exception 'Return #% — its credit is already settled', v_c.challan_number using errcode = '23514'; end if;
    select coalesce(sum(case when is_reversal then -amount else amount end), 0) into v_ledger
      from cash_challan_payments where challan_id = v_id;
    if v_ledger is distinct from v_c.amount_paid then raise exception 'Return #% payment ledger is out of sync', v_c.challan_number; end if;
    v_key := coalesce(v_c.customer_id::text, 'name:' || btrim(lower(coalesce(v_c.customer_name, ''))));
    if v_cust is null then v_cust := v_key;
    elsif v_cust <> v_key then
      raise exception 'Returns can only settle the same customer''s challans' using errcode = '23514';
    end if;
    v_ret_ids := v_ret_ids || v_id; v_ret_nums := v_ret_nums || v_c.challan_number;
    v_ret_left := v_ret_left || v_remaining; v_ret_used := v_ret_used || 0::numeric;
    v_ret_paid := v_ret_paid || v_c.amount_paid;
  end loop;

  -- 2. Sales. Each one is paid from the pooled credit first — as mirrored
  --    'Return Credit' pairs, exactly like apply_return_credit, so a later
  --    unpay / void / undo hands that credit back to the right return —
  --    and the rest in p_mode, as far as the money received reaches. A bill
  --    it only partly reaches becomes 'partial' with the rest still due; a
  --    bill it does not reach at all is left exactly as it was. When returns
  --    are netted, a sale that cannot be paid aborts the whole batch: the
  --    customer's figure was counted net of every selected bill.
  foreach v_id in array v_sale_ids loop
    select id, challan_number, status, is_return, total, coalesce(amount_paid, 0) as amount_paid, customer_id, customer_name
      into v_c from cash_challans where id = v_id for update;
    if not found then
      if v_has_returns then raise exception 'A selected challan no longer exists — nothing was saved' using errcode = '23514'; end if;
      v_results := v_results || jsonb_build_object('challan_id', v_id, 'skipped', 'not found');
      continue;
    end if;
    if v_c.is_return then
      if v_has_returns then raise exception 'Challan #% is a return — nothing was saved', v_c.challan_number using errcode = '23514'; end if;
      v_results := v_results || jsonb_build_object('challan_id', v_id, 'challan_number', v_c.challan_number, 'skipped', 'is a return');
      continue;
    end if;
    if v_c.status not in ('unpaid', 'partial') then
      if v_has_returns then raise exception 'Challan #% is already % — nothing was saved', v_c.challan_number, v_c.status using errcode = '23514'; end if;
      v_results := v_results || jsonb_build_object('challan_id', v_id, 'challan_number', v_c.challan_number, 'skipped', 'already ' || v_c.status);
      continue;
    end if;
    v_outstanding := round(v_c.total - v_c.amount_paid, 2);
    if v_outstanding <= 0 then
      if v_has_returns then raise exception 'Challan #% has nothing outstanding — nothing was saved', v_c.challan_number using errcode = '23514'; end if;
      v_results := v_results || jsonb_build_object('challan_id', v_id, 'challan_number', v_c.challan_number, 'skipped', 'nothing outstanding');
      continue;
    end if;
    select coalesce(sum(case when is_reversal then -amount else amount end), 0) into v_ledger
      from cash_challan_payments where challan_id = v_id;
    if v_ledger is distinct from v_c.amount_paid then
      if v_has_returns then raise exception 'Challan #% payment ledger is out of sync — nothing was saved', v_c.challan_number; end if;
      v_results := v_results || jsonb_build_object('challan_id', v_id, 'challan_number', v_c.challan_number, 'skipped', 'payment ledger out of sync');
      continue;
    end if;
    if v_has_returns then
      v_key := coalesce(v_c.customer_id::text, 'name:' || btrim(lower(coalesce(v_c.customer_name, ''))));
      if v_key <> v_cust then
        raise exception 'Returns can only settle the same customer''s challans' using errcode = '23514';
      end if;
    end if;

    begin
      v_cash := v_outstanding;
      v_k := 1;
      while v_cash > 0.009 and v_k <= coalesce(array_length(v_ret_ids, 1), 0) loop
        v_x := least(v_cash, v_ret_left[v_k]);
        if v_x > 0.009 then
          insert into cash_challan_payments (challan_id, amount, payment_mode, payment_date, paid_by, notes, batch_id, is_reversal, settled_against)
          values (v_id, v_x, 'Return Credit', p_date, auth.uid(),
                  'Return credit from #' || v_ret_nums[v_k] || ' applied (batch ' || p_batch_id || ')', p_batch_id, false, v_ret_ids[v_k]);
          insert into cash_challan_payments (challan_id, amount, payment_mode, payment_date, paid_by, notes, batch_id, is_reversal, settled_against)
          values (v_ret_ids[v_k], v_x, 'Return Credit', p_date, auth.uid(),
                  'Credit applied to challan #' || v_c.challan_number || ' (batch ' || p_batch_id || ')', p_batch_id, false, v_id);
          v_ret_left[v_k] := round(v_ret_left[v_k] - v_x, 2);
          v_ret_used[v_k] := round(v_ret_used[v_k] + v_x, 2);
          v_cash := round(v_cash - v_x, 2);
        end if;
        v_k := v_k + 1;
      end loop;

      -- v_cash is what this bill still needs in money; v_pay is what it gets.
      v_pay := case when v_money is null then v_cash else least(v_cash, greatest(v_money, 0)) end;
      v_short := round(v_cash - v_pay, 2);
      v_applied := round(v_outstanding - v_short, 2);
      if v_applied <= 0.009 then
        -- Neither credit nor money reached this bill: it stays as it was.
        v_results := v_results || jsonb_build_object('challan_id', v_id, 'challan_number', v_c.challan_number,
          'untouched', true, 'pending', v_outstanding, 'total', v_c.total);
      else
        update cash_challans set
          status = case when v_short > 0.009 then 'partial' else 'paid' end,
          amount_paid = case when v_short > 0.009 then round(v_c.amount_paid + v_applied, 2) else total end,
          payment_mode = case when v_pay > 0.009 then p_mode else 'Return Credit' end,
          payment_date = p_date, modified_by = auth.uid(), updated_at = now()
        where id = v_id;
        if v_pay > 0.009 then
          insert into cash_challan_payments (challan_id, amount, payment_mode, payment_date, paid_by, notes, batch_id, is_reversal)
          values (v_id, v_pay, p_mode, p_date, auth.uid(), nullif(p_note, ''), p_batch_id, false);
        end if;
        perform audit_write('cash_challan', case when p_refund then 'SETTLE_REFUND' else 'BULK_PAY' end, v_id::text,
          case when p_refund then 'Settled against returns' else 'Bulk paid' end || ' (' || p_batch_id || ') — ₹' || inr_text(v_applied)
            || case when v_applied - v_pay > 0.009 then ' (₹' || inr_text(v_applied - v_pay) || ' return credit'
                      || case when v_pay > 0.009 then ' + ₹' || inr_text(v_pay) || ' via ' || p_mode else '' end || ')'
                    else ' via ' || p_mode end
            || case when v_short > 0.009 then ' — ₹' || inr_text(v_short) || ' still pending (customer paid short)' else '' end,
          jsonb_build_object('status', jsonb_build_object('from', v_c.status, 'to', case when v_short > 0.009 then 'partial' else 'paid' end),
                             'amount_paid', jsonb_build_object('from', v_c.amount_paid, 'to', round(v_c.amount_paid + v_applied, 2))) || coalesce(p_extra, '{}'::jsonb));
        v_results := v_results || jsonb_build_object(
          'challan_id', v_id, 'challan_number', v_c.challan_number,
          'prev_status', v_c.status, 'prev_paid', v_c.amount_paid, 'paid', v_applied, 'total', v_c.total,
          'credit', round(v_applied - v_pay, 2), 'pending', greatest(v_short, 0));
        -- Last, so a bill that failed and rolled back keeps its money for the next.
        if v_money is not null then v_money := round(v_money - v_pay, 2); end if;
      end if;
    exception when others then
      -- Netted batches must be all-or-nothing (the credit arrays above are
      -- plain variables and do not roll back with the subtransaction).
      if v_has_returns then raise; end if;
      v_results := v_results || jsonb_build_object('challan_id', v_id, 'challan_number', v_c.challan_number, 'skipped', sqlerrm);
    end;
  end loop;

  -- 3. Credit left after the sales: a refund batch hands ALL of it back.
  --    An amount typed by the operator must match it — a part refund would
  --    book money that was not handed over (or leave credit behind that a
  --    later handover locks), so it is refused instead of guessed.
  v_left_total := 0;
  for v_k in 1 .. coalesce(array_length(v_ret_ids, 1), 0) loop v_left_total := v_left_total + v_ret_left[v_k]; end loop;
  if coalesce(p_refund, false) and v_has_returns then
    v_refund := round(v_left_total, 2);
    if p_received is not null and abs(round(p_received, 2) - v_refund) > 0.009 then
      raise exception 'Refund ₹% does not match the ₹% credit left — refund it all, or apply part of the credit from the return', inr_text(p_received), inr_text(v_refund) using errcode = '23514';
    end if;
    for v_k in 1 .. coalesce(array_length(v_ret_ids, 1), 0) loop
      exit when v_refund <= 0.009;
      v_x := least(v_refund, v_ret_left[v_k]);
      if v_x > 0.009 then
        insert into cash_challan_payments (challan_id, amount, payment_mode, payment_date, paid_by, notes, batch_id, is_reversal)
        values (v_ret_ids[v_k], v_x, p_mode, p_date, auth.uid(), 'Refunded to customer in batch ' || p_batch_id, p_batch_id, false);
        v_ret_left[v_k] := round(v_ret_left[v_k] - v_x, 2);
        v_ret_used[v_k] := round(v_ret_used[v_k] + v_x, 2);
        v_refund := round(v_refund - v_x, 2);
      end if;
    end loop;
  end if;

  -- 4. Stamp each return with what this batch used of it.
  for v_k in 1 .. coalesce(array_length(v_ret_ids, 1), 0) loop
    continue when v_ret_used[v_k] <= 0;
    update cash_challans set
      amount_paid = round(v_ret_paid[v_k] + v_ret_used[v_k], 2),
      payment_mode = 'Return Credit', payment_date = p_date,
      modified_by = auth.uid(), updated_at = now()
    where id = v_ret_ids[v_k];
    perform audit_write('cash_challan', 'RETURN_SETTLED', v_ret_ids[v_k]::text,
      'Return credit ₹' || inr_text(v_ret_used[v_k]) || ' used in batch ' || p_batch_id
        || case when v_ret_left[v_k] > 0.009 then ' — ₹' || inr_text(v_ret_left[v_k]) || ' credit left' else '' end,
      jsonb_build_object('amount_paid', jsonb_build_object('from', v_ret_paid[v_k], 'to', round(v_ret_paid[v_k] + v_ret_used[v_k], 2))));
    v_results := v_results || jsonb_build_object('challan_id', v_ret_ids[v_k], 'challan_number', v_ret_nums[v_k],
      'is_return', true, 'settled', v_ret_used[v_k], 'credit_left', v_ret_left[v_k]);
  end loop;

  return v_results;
end;
$function$;

-- undo_challan_batch: the body below is the one live before this migration
-- with two changes — 'partial' is accepted beside 'paid', and the history
-- line records the status the bill really had.

create or replace function public.undo_challan_batch(p_batch_id text, p_undo_batch_id text, p_user uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
as $function$
declare
  v_ch record;
  v_challan record;
  v_leg record;
  v_ret record;
  v_rev numeric;
  v_remaining numeric;
  v_x numeric;
  v_results jsonb := '[]'::jsonb;
  v_actor uuid := coalesce(auth.uid(), p_user);
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_note text := 'Undo ' || p_batch_id;
begin
  if v_actor is null then raise exception 'Sign in to undo a batch'; end if;
  if coalesce(btrim(p_batch_id), '') = '' then raise exception 'Batch id is required' using errcode = '23514'; end if;
  perform set_config('app.challan_rpc', 'on', true);
  -- A batch may be undone exactly once.
  if exists (
    select 1 from cash_challan_payments
    where is_reversal and notes = v_note
  ) then
    raise exception 'Batch % has already been undone.', p_batch_id using errcode = '23514';
  end if;

  -- One step per challan (not per row): a short-paid bill carries both a
  -- money row and a 'Write-off' row, and a credit-paid bill carries
  -- 'Return Credit' rows — all of them come back together.
  for v_ch in
    select p.challan_id, max(p.created_at) as at, bool_or(c.is_return) as is_ret
      from cash_challan_payments p join cash_challans c on c.id = p.challan_id
     where p.batch_id = p_batch_id and not p.is_reversal
     group by p.challan_id
     order by bool_or(c.is_return), p.challan_id
  loop
    select id, challan_number, coalesce(amount_paid, 0) as amount_paid, status, total
      into v_challan from cash_challans where id = v_ch.challan_id for update;
    if not found or v_challan.status = 'voided' then
      v_results := v_results || jsonb_build_object('challan_id', v_ch.challan_id, 'challan_number', v_challan.challan_number, 'skipped', 'voided since the batch');
      continue;
    end if;

    if v_ch.is_ret then
      -- A return's credit legs are undone from the sale's side (below,
      -- already done because sales sort first); here only a refund paid out
      -- of it in this batch comes back.
      v_rev := 0;
      for v_leg in
        select payment_mode, sum(amount) as amt from cash_challan_payments
         where challan_id = v_challan.id and batch_id = p_batch_id and not is_reversal and payment_mode <> 'Return Credit'
         group by payment_mode having sum(amount) > 0
      loop
        v_x := least(round(v_leg.amt, 2), round(v_challan.amount_paid - v_rev, 2));
        continue when v_x <= 0;
        insert into cash_challan_payments (challan_id, amount, payment_mode, payment_date, paid_by, notes, is_reversal, batch_id)
        values (v_challan.id, v_x, v_leg.payment_mode, v_today, v_actor, v_note, true, p_undo_batch_id);
        v_rev := v_rev + v_x;
      end loop;
      continue when v_rev <= 0;
      v_remaining := greatest(round(v_challan.amount_paid - v_rev, 2), 0);
      update cash_challans set amount_paid = v_remaining, modified_by = v_actor, updated_at = now() where id = v_challan.id;
      perform audit_write('cash_challan', 'BATCH_UNDO', v_challan.id::text,
        'Undo batch ' || p_batch_id || ' (reversal ' || p_undo_batch_id || ') — refund ₹' || inr_text(v_rev) || ' taken back, credit restored on return #' || v_challan.challan_number,
        jsonb_build_object('amount_paid', jsonb_build_object('from', v_challan.amount_paid, 'to', v_remaining)));
      v_results := v_results || jsonb_build_object('challan_id', v_challan.id, 'challan_number', v_challan.challan_number,
        'is_return', true, 'prev_paid', v_challan.amount_paid, 'remaining', v_remaining);
      continue;
    end if;

    -- A sale is undone only if nothing touched its payments after the
    -- batch: a bill unpaid and re-paid since must keep the newer payment.
    -- 'partial' counts too: a short Bulk Pay leaves its last bill partial.
    if v_challan.status not in ('paid', 'partial') or exists (
      select 1 from cash_challan_payments
       where challan_id = v_challan.id and created_at > v_ch.at and batch_id is distinct from p_batch_id
    ) then
      v_results := v_results || jsonb_build_object('challan_id', v_challan.id, 'challan_number', v_challan.challan_number, 'skipped', 'changed since the batch');
      continue;
    end if;

    v_rev := 0;
    -- Money legs (the batch's mode and any Write-off).
    for v_leg in
      select payment_mode, sum(amount) as amt from cash_challan_payments
       where challan_id = v_challan.id and batch_id = p_batch_id and not is_reversal and payment_mode <> 'Return Credit'
       group by payment_mode having sum(amount) > 0
    loop
      insert into cash_challan_payments (challan_id, amount, payment_mode, payment_date, paid_by, notes, is_reversal, batch_id)
      values (v_challan.id, round(v_leg.amt, 2), v_leg.payment_mode, v_today, v_actor, v_note, true, p_undo_batch_id);
      v_rev := v_rev + round(v_leg.amt, 2);
    end loop;
    -- Credit legs: each goes back to the return it came from.
    for v_leg in
      select settled_against, sum(amount) as amt from cash_challan_payments
       where challan_id = v_challan.id and batch_id = p_batch_id and not is_reversal and payment_mode = 'Return Credit'
       group by settled_against having sum(amount) > 0
    loop
      insert into cash_challan_payments (challan_id, amount, payment_mode, payment_date, paid_by, notes, is_reversal, batch_id, settled_against)
      values (v_challan.id, round(v_leg.amt, 2), 'Return Credit', v_today, v_actor, v_note, true, p_undo_batch_id, v_leg.settled_against);
      v_rev := v_rev + round(v_leg.amt, 2);
      select id, challan_number, coalesce(amount_paid, 0) as amount_paid, status into v_ret
        from cash_challans where id = v_leg.settled_against for update;
      if found and v_ret.status <> 'voided' then
        v_x := least(round(v_leg.amt, 2), v_ret.amount_paid);
        update cash_challans set amount_paid = round(v_ret.amount_paid - v_x, 2), modified_by = v_actor, updated_at = now()
         where id = v_ret.id;
        insert into cash_challan_payments (challan_id, amount, payment_mode, payment_date, paid_by, notes, is_reversal, batch_id, settled_against)
        values (v_ret.id, v_x, 'Return Credit', v_today, v_actor,
                'Credit restored — batch ' || p_batch_id || ' undone', true, p_undo_batch_id, v_challan.id);
        perform audit_write('cash_challan', 'CREDIT_RESTORED', v_ret.id::text,
          'Return #' || v_ret.challan_number || ' — ₹' || inr_text(v_x) || ' credit handed back (batch ' || p_batch_id || ' undone)',
          jsonb_build_object('amount_paid', jsonb_build_object('from', v_ret.amount_paid, 'to', round(v_ret.amount_paid - v_x, 2))));
      end if;
    end loop;
    continue when v_rev <= 0;

    v_remaining := greatest(round(v_challan.amount_paid - v_rev, 2), 0);
    if v_remaining > 0 then
      update cash_challans
        set status = 'partial', amount_paid = v_remaining, modified_by = v_actor, updated_at = now()
        where id = v_challan.id;
    else
      update cash_challans
        set status = 'unpaid', amount_paid = 0, payment_mode = null, payment_date = null,
            modified_by = v_actor, updated_at = now()
        where id = v_challan.id;
    end if;
    perform audit_write('cash_challan', 'BATCH_UNDO', v_challan.id::text,
      'Undo batch ' || p_batch_id || ' (reversal ' || p_undo_batch_id || ') — ₹' || inr_text(v_rev) || ' reversed on #' || v_challan.challan_number,
      jsonb_build_object('status', jsonb_build_object('from', v_challan.status, 'to', case when v_remaining > 0 then 'partial' else 'unpaid' end),
                         'amount_paid', jsonb_build_object('from', v_challan.amount_paid, 'to', v_remaining)));
    v_results := v_results || jsonb_build_object(
      'challan_id', v_challan.id,
      'challan_number', v_challan.challan_number,
      'prev_paid', v_challan.amount_paid,
      'remaining', v_remaining
    );
  end loop;
  return v_results;
end;
$function$;
