-- Flow: Ready stock cannot hold more than QC has passed.
--
-- Why: owner, 2026-12-07 ("Ready stock and QC should have co-relation. For
-- example if QC has 10, ready to stock can't have 12. Show error."). The two
-- steps were typed separately, so a pipeline could show 12 pieces in stock
-- while QC had only 10 whole sets.
--
-- What: after a lot is added to flow_stock_entries, the pipeline's lots in
-- total must not be more than the whole sets on its QC step(s) (their
-- qty_done — kept by flow_qc_receipts, or typed on a QC step that has no
-- receipts). A pipeline with no QC step is not limited. Removing a lot is
-- never refused. SECURITY INVOKER; the app shows the message as it is.

create or replace function public.flow_stock_entries_guard()
returns trigger
language plpgsql
set search_path to 'public'
as $function$
declare
  v_steps int;
  v_qc numeric;
  v_stock numeric;
begin
  select count(*), coalesce(sum(qty_done), 0) into v_steps, v_qc
    from flow_steps where pipeline_id = new.pipeline_id and kind = 'qc';
  if v_steps = 0 then return null; end if;
  select coalesce(sum(qty), 0) into v_stock from flow_stock_entries where pipeline_id = new.pipeline_id;
  if v_stock > v_qc then
    raise exception 'Ready stock cannot be more than QC has passed — QC has % and this would make % in stock. Enter what came in at the QC step first.',
      trim_scale(v_qc), trim_scale(v_stock) using errcode = '23514';
  end if;
  return null;
end;
$function$;

create trigger flow_stock_entries_guard
  after insert on public.flow_stock_entries
  for each row execute function public.flow_stock_entries_guard();
