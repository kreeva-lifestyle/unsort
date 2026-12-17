-- Cash Challan — Undo Batch dates its reversal on the batch's own day.
--
-- WHY (owner, 17 Dec 2026, "Fix both"): a Bulk Pay entered on 16 Dec,
-- undone a minute later and entered again showed in the Cash Book and on the
-- customer's statement as ₹28,154 received on 16 Dec and −₹14,077 on 17 Dec:
-- undo_challan_batch dated every reversal row TODAY, not on the day the
-- payment it takes back was dated. The totals were right; the days were not.
--
-- NOW: each reversal row is dated the day the batch put on that challan, so
-- that day nets to zero and the next day is untouched. Only money already
-- counted in a signed or pending cash handover keeps the old rule (today),
-- because a counted day cannot change. Nothing else in the function changes:
-- the once-only check, the skip rules, the credit hand-back and the audit
-- lines are as before. Signature and grants unchanged.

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
  -- The day each reversal is dated (see the loop): the batch's own day, or today for money a cash handover already counted.
  v_on date;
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
    select p.challan_id, max(p.created_at) as at, bool_or(c.is_return) as is_ret,
           max(p.payment_date) as paid_on, coalesce(bool_or(h.status in ('confirmed', 'pending')), false) as counted
      from cash_challan_payments p join cash_challans c on c.id = p.challan_id
      left join cash_handovers h on h.id = p.handover_id
     where p.batch_id = p_batch_id and not p.is_reversal
     group by p.challan_id
     order by bool_or(c.is_return), p.challan_id
  loop
    -- An undo takes back a batch entered by mistake, so its reversal goes on the day the batch put on that
    -- challan: that day's Cash Book and the customer's statement then net to zero (owner, 17 Dec 2026, after an
    -- undo dated the next day showed a payment twice on one day and a minus on the next). Money a signed or
    -- pending cash handover already counted cannot change its day, so that reversal stays on today.
    v_on := case when v_ch.counted or v_ch.paid_on is null then v_today else least(v_ch.paid_on, v_today) end;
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
        values (v_challan.id, v_x, v_leg.payment_mode, v_on, v_actor, v_note, true, p_undo_batch_id);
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
      values (v_challan.id, round(v_leg.amt, 2), v_leg.payment_mode, v_on, v_actor, v_note, true, p_undo_batch_id);
      v_rev := v_rev + round(v_leg.amt, 2);
    end loop;
    -- Credit legs: each goes back to the return it came from.
    for v_leg in
      select settled_against, sum(amount) as amt from cash_challan_payments
       where challan_id = v_challan.id and batch_id = p_batch_id and not is_reversal and payment_mode = 'Return Credit'
       group by settled_against having sum(amount) > 0
    loop
      insert into cash_challan_payments (challan_id, amount, payment_mode, payment_date, paid_by, notes, is_reversal, batch_id, settled_against)
      values (v_challan.id, round(v_leg.amt, 2), 'Return Credit', v_on, v_actor, v_note, true, p_undo_batch_id, v_leg.settled_against);
      v_rev := v_rev + round(v_leg.amt, 2);
      select id, challan_number, coalesce(amount_paid, 0) as amount_paid, status into v_ret
        from cash_challans where id = v_leg.settled_against for update;
      if found and v_ret.status <> 'voided' then
        v_x := least(round(v_leg.amt, 2), v_ret.amount_paid);
        update cash_challans set amount_paid = round(v_ret.amount_paid - v_x, 2), modified_by = v_actor, updated_at = now()
         where id = v_ret.id;
        insert into cash_challan_payments (challan_id, amount, payment_mode, payment_date, paid_by, notes, is_reversal, batch_id, settled_against)
        values (v_ret.id, v_x, 'Return Credit', v_on, v_actor,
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
