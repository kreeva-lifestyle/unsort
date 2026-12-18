-- Jobwork — a send-out or receipt cannot be deleted when that would leave impossible numbers.
--
-- WHY (owner, 18 Dec 2026, the 3rd fix of the Jobwork bug check: "fix all three"): a wrong send-out or
-- receipt is deleted from the job page ("Use this only to fix a wrong entry"), straight from the table.
-- Nothing looked at what came after it, so a job could be left with numbers that cannot be:
--   - a rework send-out deleted after those pieces came back: more received than the job's pieces;
--   - a receipt deleted after its rejected pieces went back for rework: more rework than rejected;
--   - a send-out with material deleted after that material came back: more material back than sent.
-- Receive and Send out already refuse these numbers when an entry is added (add_jobwork_entry). This
-- trigger keeps the same rules when one is deleted, and the message says what to delete first.
-- A hand-over or receipt that nothing later depends on can still be deleted as before.

create or replace function public.jobwork_entry_delete_check()
 returns trigger
 language plpgsql
 set search_path to 'public'
as $function$
declare
  o jobwork_orders%rowtype; v_ok numeric; v_rej numeric; v_rew numeric; v_w text; v_m record;
begin
  -- The job row is locked, as Receive and Send out lock it, so an entry added meanwhile waits.
  select * into o from jobwork_orders where id = old.order_id for update;
  if not found then return old; end if;
  select coalesce(sum(pcs_ok), 0), coalesce(sum(pcs_rejected), 0), coalesce(sum(pcs_rework), 0)
    into v_ok, v_rej, v_rew from jobwork_entries where order_id = old.order_id and id <> old.id;
  v_w := case when o.qty_unit = 'm' then 'm' else 'pieces' end;
  if old.kind = 'in' and v_rew > v_rej + 0.0005 then
    raise exception using errcode = '23514', message = format(
      'This receipt cannot be deleted: %s of its rejected %s already went back for rework. Delete that rework send-out first.',
      trim_scale(round(v_rew - v_rej, 2)), v_w);
  end if;
  if old.kind = 'out' and v_ok + v_rej - v_rew > o.pieces + 0.0005 then
    raise exception using errcode = '23514', message = format(
      'This send-out cannot be deleted: the %s it sent back for rework already came back. Delete those receipts first.', v_w);
  end if;
  if old.kind = 'out' then
    select m.name, case lower(btrim(m.unit)) when 'meter' then 'm' when 'meters' then 'm' else lower(btrim(m.unit)) end as unit, s.sent, s.back
      into v_m
      from jobwork_materials m
      cross join lateral (
        select coalesce(sum(l.qty) filter (where e.kind = 'out' and e.id <> old.id), 0) as sent,
               coalesce(sum(l.qty) filter (where e.kind = 'in'), 0) as back
          from jobwork_entry_lines l join jobwork_entries e on e.id = l.entry_id
         where l.material_id = m.id) s
     where m.id in (select material_id from jobwork_entry_lines where entry_id = old.id)
       and s.back > s.sent + 0.0005
     order by m.sort_order
     limit 1;
    if found then
      raise exception using errcode = '23514', message = format(
        'This send-out cannot be deleted: %s %s of %s already came back. Delete that receipt first.',
        trim_scale(round(v_m.back, 3)), v_m.unit, v_m.name);
    end if;
  end if;
  return old;
end $function$;

-- After the guard (trg_jobwork_entries_guard: the job must be open), by name order.
do $do$
begin
  if not exists (select 1 from pg_trigger where tgname = 'trg_jobwork_entries_keep_numbers' and tgrelid = 'public.jobwork_entries'::regclass) then
    create trigger trg_jobwork_entries_keep_numbers
      before delete on public.jobwork_entries
      for each row execute function public.jobwork_entry_delete_check();
  end if;
end $do$;
