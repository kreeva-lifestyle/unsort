-- Purchase Orders — "Job Work" is no longer a purchase order type.
--
-- WHY (owner, 27 Dec 2026: "Remove jobwork from PO, not needed"): job work
-- has its own module (Jobwork), and no purchase order has ever been raised
-- as "Job Work" — all 182 are Fabric or Material. The PO form and the filter
-- stop offering it, and the database now accepts only fabric or material:
--   * po_check_money (run by every PO save, revise and approve) refuses any
--     other type with the same "Pick the purchase order type" message;
--   * a second table check says the same for any write that skips it. It is
--     added next to the old chk_po_type (which still lists job_work) rather
--     than replacing it, so nothing is taken away; together they allow only
--     fabric and material.

create or replace function public.po_check_money(p_po jsonb, p_items jsonb)
 returns void
 language plpgsql
 stable
 set search_path to 'public'
as $function$
declare
  v_item jsonb; v_qty numeric; v_rate numeric; v_subtotal numeric := 0; v_disc_amt numeric; v_after numeric; v_tax_amt numeric; v_grand numeric;
  v_disc_type text := nullif(p_po->>'discount_type',''); v_disc_val numeric := coalesce((p_po->>'discount_value')::numeric,0);
  v_tax_pct numeric := coalesce((p_po->>'tax_percent')::numeric,0); v_other numeric := coalesce((p_po->>'other_charges')::numeric,0);
  v_round numeric := coalesce((p_po->>'round_off')::numeric,0);
begin
  if coalesce(nullif(p_po->>'po_type',''), '') not in ('fabric','material') then
    raise exception 'Pick the purchase order type' using errcode='23514';
  end if;
  if v_disc_type is not null and v_disc_type not in ('flat','percentage') then
    raise exception 'Unknown discount type' using errcode='23514';
  end if;
  if v_disc_val < 0 or (v_disc_type = 'percentage' and v_disc_val > 100) then
    raise exception 'Discount is out of range' using errcode='23514';
  end if;
  if v_tax_pct < 0 or v_tax_pct > 100 then raise exception 'Tax must be between 0 and 100 percent' using errcode='23514'; end if;
  if v_other < 0 then raise exception 'Other charges cannot be negative' using errcode='23514'; end if;
  if abs(v_round) > 999.99 then raise exception 'Round-off must be within 999.99' using errcode='23514'; end if;
  for v_item in select value from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    v_qty := (v_item->>'quantity')::numeric; v_rate := nullif(v_item->>'rate','')::numeric;
    if v_rate is not null and v_rate < 0 then raise exception 'Rate cannot be negative' using errcode='23514'; end if;
    v_subtotal := v_subtotal + round(coalesce(v_rate,0) * coalesce(v_qty,0), 2);
  end loop;
  v_disc_amt := case when v_disc_type = 'percentage' then round(v_subtotal * v_disc_val / 100, 2) else least(greatest(v_disc_val,0), v_subtotal) end;
  v_after := v_subtotal - v_disc_amt; v_tax_amt := round(v_after * v_tax_pct / 100, 2);
  v_grand := round(v_after + v_tax_amt + v_other + v_round, 2);
  if v_grand < 0 then raise exception 'Grand total cannot be negative' using errcode='23514'; end if;
end $function$;

alter table public.purchase_orders
  add constraint chk_po_type_fabric_material check (po_type in ('fabric', 'material'));
