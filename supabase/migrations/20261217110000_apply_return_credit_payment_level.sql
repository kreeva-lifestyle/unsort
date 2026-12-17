-- Cash Challan — "Apply credit" follows the payment-level cash handover.
--
-- WHY (server log, 17 Dec 2026): "Apply credit" refused a return's remaining
-- credit four times in a row ("Part of this return was settled inside a
-- confirmed or pending cash handover period…"), while Bulk Pay applied the
-- same credit to the same customer's bills minutes later. The refusal came
-- from three DATE checks written in July as a stopgap until handovers moved
-- to payments (this function's own comment: "payment-level membership fixes
-- this permanently"). Since 3–4 Nov a cash handover counts each payment row on
-- its own day, leaves Return Credit rows out (they are adjustments, not money),
-- and the date locks on payments were retired (challan_check_handover_open and
-- prevent_locked_challan_payment_insert now do nothing). Only this function
-- still checked dates, so it refused what every other payment path allows.
--
-- WHAT: the three date checks go. A challan actually stamped by a confirmed or
-- pending handover is still refused — the rule prevent_locked_challan_mutation
-- enforces anyway — now said first, in plain words, for the bill and for the
-- return. Nothing else in the function changes.
create or replace function public.apply_return_credit(p_return_id uuid, p_challan_id uuid, p_amount numeric default null::numeric)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_role text; v_active boolean;
  v_ret cash_challans%rowtype; v_sale cash_challans%rowtype;
  v_credit numeric; v_outstanding numeric; v_amount numeric;
  v_batch text; v_new_paid numeric; v_sale_sum numeric; v_ret_sum numeric;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_details text;
begin
  select role, is_active into v_role, v_active from profiles where id = auth.uid();
  if v_role is null or v_active is distinct from true or v_role not in ('admin','manager','operator') then
    raise exception 'Only admin/manager/operator can apply return credit';
  end if;
  if p_return_id = p_challan_id then raise exception 'Pick two different records'; end if;

  -- Deterministic lock order avoids deadlocks between concurrent applications.
  if p_return_id < p_challan_id then
    select * into v_ret  from cash_challans where id = p_return_id  for update;
    select * into v_sale from cash_challans where id = p_challan_id for update;
  else
    select * into v_sale from cash_challans where id = p_challan_id for update;
    select * into v_ret  from cash_challans where id = p_return_id  for update;
  end if;
  if v_ret.id  is null then raise exception 'Return not found'; end if;
  if v_sale.id is null then raise exception 'Challan not found'; end if;
  if v_ret.is_return is distinct from true then raise exception 'Not a return challan'; end if;
  if v_sale.is_return then raise exception 'Credit can only be applied to a sales challan'; end if;
  if v_ret.status = 'voided' or v_sale.status = 'voided' then raise exception 'Voided challans cannot be settled'; end if;
  if v_sale.status not in ('unpaid','partial') then raise exception 'Challan #% has no pending amount', v_sale.challan_number; end if;

  -- Same customer only: the credit belongs to the return's customer.
  if not (
    (v_ret.customer_id is not null and v_ret.customer_id = v_sale.customer_id)
    or (v_ret.customer_id is null and v_sale.customer_id is null
        and btrim(lower(coalesce(v_ret.customer_name,''))) <> ''
        and btrim(lower(coalesce(v_ret.customer_name,''))) = btrim(lower(coalesce(v_sale.customer_name,''))))
  ) then
    raise exception 'Return credit can only go to the same customer''s challan';
  end if;

  v_credit := v_ret.total - coalesce(v_ret.amount_paid, 0);
  v_outstanding := v_sale.total - coalesce(v_sale.amount_paid, 0);
  if v_credit <= 0 then raise exception 'This return''s credit is already fully used'; end if;
  if v_outstanding <= 0 then raise exception 'Challan #% has no pending amount', v_sale.challan_number; end if;
  v_amount := round(coalesce(p_amount, least(v_credit, v_outstanding)), 2);
  if v_amount <= 0 or v_amount > least(v_credit, v_outstanding) then
    raise exception 'Amount exceeds the remaining credit or the pending amount';
  end if;

  -- A challan counted in a confirmed or pending cash handover cannot change
  -- (prevent_locked_challan_mutation refuses it too): say which, in plain words.
  if v_sale.handover_id is not null and exists (
    select 1 from cash_handovers where id = v_sale.handover_id and status in ('confirmed','pending')
  ) then
    raise exception 'Challan #% was already counted in a cash handover — it cannot take more payments unless that handover is reopened by an admin.', v_sale.challan_number;
  end if;
  if v_ret.handover_id is not null and exists (
    select 1 from cash_handovers where id = v_ret.handover_id and status in ('confirmed','pending')
  ) then
    raise exception 'Return #% was already counted in a cash handover — its credit cannot be used unless that handover is reopened by an admin.', v_ret.challan_number;
  end if;

  -- Both ledgers must reconcile BEFORE we write, so the payment-sync trigger
  -- cannot abort halfway with a confusing message.
  select coalesce(sum(case when is_reversal then -amount else amount end),0) into v_sale_sum from cash_challan_payments where challan_id = v_sale.id;
  select coalesce(sum(case when is_reversal then -amount else amount end),0) into v_ret_sum  from cash_challan_payments where challan_id = v_ret.id;
  if v_sale_sum is distinct from coalesce(v_sale.amount_paid,0) then raise exception 'Challan #% payment ledger is out of sync', v_sale.challan_number; end if;
  if v_ret_sum  is distinct from coalesce(v_ret.amount_paid,0)  then raise exception 'Return #% payment ledger is out of sync', v_ret.challan_number; end if;

  v_batch := 'RC-' || upper(to_char(clock_timestamp(), 'YYMMDDHH24MISSMS'));
  perform set_config('app.challan_rpc', 'on', true);

  -- Leg 1: pay down the sale (challan first, then its payment row, so the
  -- sync trigger always sees a reconciled ledger).
  v_new_paid := coalesce(v_sale.amount_paid,0) + v_amount;
  update cash_challans set
    status = case when v_new_paid >= v_sale.total then 'paid' else 'partial' end,
    amount_paid = v_new_paid, payment_mode = 'Return Credit',
    payment_date = v_today, modified_by = auth.uid(), updated_at = now()
  where id = v_sale.id;
  insert into cash_challan_payments (challan_id, amount, payment_mode, payment_date, paid_by, notes, batch_id, settled_against)
  values (v_sale.id, v_amount, 'Return Credit', v_today, auth.uid(),
          'Return credit from #' || v_ret.challan_number || ' applied', v_batch, v_ret.id);

  -- Leg 2: consume the return's credit (same day; Return Credit rows are
  -- adjustments that no cash handover counts).
  update cash_challans set
    amount_paid = coalesce(amount_paid,0) + v_amount, payment_mode = 'Return Credit',
    payment_date = v_today, modified_by = auth.uid(), updated_at = now()
  where id = v_ret.id;
  insert into cash_challan_payments (challan_id, amount, payment_mode, payment_date, paid_by, notes, batch_id, settled_against)
  values (v_ret.id, v_amount, 'Return Credit', v_today, auth.uid(),
          'Credit applied to challan #' || v_sale.challan_number, v_batch, v_sale.id);

  v_details := 'Return credit ₹' || inr_text(v_amount) || ' from #' || v_ret.challan_number || ' applied to challan #' || v_sale.challan_number
    || ' (' || v_batch || ') — pending now ₹' || inr_text(v_sale.total - v_new_paid) || ', credit left ₹' || inr_text(v_credit - v_amount);
  perform audit_write('cash_challan', 'CREDIT_APPLIED', v_sale.id::text, v_details);
  perform audit_write('cash_challan', 'CREDIT_APPLIED', v_ret.id::text, v_details);

  return jsonb_build_object('ok', true, 'applied', v_amount, 'batch', v_batch,
    'challan_number', v_sale.challan_number, 'return_number', v_ret.challan_number,
    'challan_pending', v_sale.total - v_new_paid,
    'credit_remaining', v_credit - v_amount);
end;
$function$;
