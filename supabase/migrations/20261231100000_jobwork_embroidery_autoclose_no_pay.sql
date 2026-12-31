-- Jobwork — an embroidery job closes by itself once its pieces and sub-components are back; payment
-- does not hold it open.
--
-- WHY (owner, 31 Dec 2026: "Auto close job work > embroidery once receive subcomponent, material and
-- pcs. Pay is not important for embroidery options. Auto close only embroidery." and then "Material is
-- not required to receive actually.")
--   jobwork_try_autoclose closed a job only when nothing was owed (bill − paid ≤ 0). Embroidery jobs
--   with a rate (most of them) therefore stayed open after everything came back. Now an embroidery job
--   (job type containing "embroid", as the app's isEmbroidery reads it) closes as soon as:
--     * no pieces are still with the jobworker,
--     * no rejected pieces are held here for rework (they still need a decision), and
--     * every sub-component given to make has come back in full (the check of 18 Dec 2026).
--   Money and material are not looked at for it. Every other job type keeps the rule it had: all
--   received, no rejected pieces held, sub-components back, and nothing owed.
--   A change of the job's type now looks again too (one more deferred trigger, beside the ones on
--   pieces, rate and sub-components), so a job changed to Embroidery after everything came back closes.
--   The app moves a closed embroidery job to the Completed tab even when it still shows money due.
--
-- jobwork_try_autoclose below is 20261218120000_jobwork_subcomponents_keep_receipts.sql with one block
-- added (marked "Embroidery").

CREATE OR REPLACE FUNCTION public.jobwork_try_autoclose(p_order uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  o jobwork_orders%rowtype; v_ok numeric; v_rej numeric; v_rew numeric; v_paid numeric; v_bill numeric;
begin
  select * into o from jobwork_orders where id = p_order for update;
  if not found or o.status <> 'open' then return; end if;
  select coalesce(sum(pcs_ok), 0), coalesce(sum(pcs_rejected), 0), coalesce(sum(pcs_rework), 0)
    into v_ok, v_rej, v_rew from jobwork_entries where order_id = p_order;
  if o.pieces - v_ok - v_rej + v_rew > 0 then return; end if;
  if v_rej - v_rew > 0 then return; end if;
  -- Sub-components still to come keep the job open (owner, 18 Dec 2026): each one given to make, matched
  -- by name as Receive matches it, must have come back in full.
  if exists (
    select 1
      from (select lower(btrim(y->>'name')) as k, sum((y->>'qty')::numeric) as q
              from jsonb_array_elements(case when jsonb_typeof(o.subcomponents) = 'array' then o.subcomponents else '[]'::jsonb end) y
             where btrim(coalesce(y->>'name', '')) <> ''
             group by 1) g
     where g.q > 0.0005 + coalesce((select sum((z->>'qty')::numeric)
                                      from jobwork_entries e cross join lateral jsonb_array_elements(coalesce(e.subs, '[]'::jsonb)) z
                                     where e.order_id = p_order and e.kind = 'in' and lower(btrim(z->>'name')) = g.k), 0)
  ) then return; end if;
  -- Embroidery (owner, 31 Dec 2026): pieces and sub-components back is enough; money and material are not looked at.
  if o.job_type ilike '%embroid%' then
    update jobwork_orders set status = 'closed',
      close_reason = 'Auto-closed — all pieces and sub-components received',
      closed_at = now(), closed_by = auth.uid()
    where id = p_order;
    perform audit_write('jobwork', 'CLOSED', p_order::text,
      'JW #' || o.jw_number || ' — open → closed automatically (embroidery: all pieces and sub-components received)');
    return;
  end if;
  select coalesce(sum(amount), 0) into v_paid from jobwork_payments where order_id = p_order;
  v_bill := round(v_ok * o.rate, 2);
  if v_bill - v_paid > 0 then return; end if;
  update jobwork_orders set status = 'closed',
    close_reason = case when v_bill > 0 then 'Auto-closed — all received and paid in full'
                        else 'Auto-closed — all received, nothing to bill' end,
    closed_at = now(), closed_by = auth.uid()
  where id = p_order;
  perform audit_write('jobwork', 'CLOSED', p_order::text,
    'JW #' || o.jw_number || ' — open → closed automatically (' ||
    case when v_bill > 0 then 'all received, paid in full' else 'all received, nothing to bill' end || ')');
end $function$;

comment on function public.jobwork_try_autoclose(uuid) is 'Closes an open job that is fully received, holds no rejected pieces for rework and has every sub-component back; any job but embroidery must also owe nothing (paid in full or nothing to bill). Called by deferred triggers only.';

-- A change of the job's type looks again too (the triggers on pieces, rate and sub-components stay as they are).
do $do$
begin
  if not exists (select 1 from pg_trigger where tgname = 'trg_jobwork_orders_autoclose_type' and tgrelid = 'public.jobwork_orders'::regclass) then
    create constraint trigger trg_jobwork_orders_autoclose_type
      after update of job_type on public.jobwork_orders
      deferrable initially deferred
      for each row
      when (new.status = 'open' and old.job_type is distinct from new.job_type)
      execute function public.jobwork_autoclose_trg();
  end if;
end $do$;

-- Open embroidery jobs that already qualify (none on 31 Dec 2026: no open embroidery job has its pieces back).
select public.jobwork_try_autoclose(id) from public.jobwork_orders where status = 'open' and job_type ilike '%embroid%';
