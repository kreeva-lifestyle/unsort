-- Jobwork — a price on every embroidery sub-component.
--
-- WHY (owner, 17 Dec 2026: "Need price for each sub component. Show total of
-- sub component. Price for sub component in jobwork is compulsory").
-- jw_clean_subcomponents, the check behind save_jobwork_order for the rows
-- kept in jobwork_orders.subcomponents, now requires a "price" on each row:
-- rupees per unit (per pc, m or head), above 0, at most 2 decimals, at most
-- 10 lakh. The line amount (number × price) and the total are worked out on
-- the screen and the job paper; they are not stored.
--
-- Rows saved before today have no price. They stay as they are until the
-- job is next edited, when the price has to be entered (JW #79 and #80 had
-- sub-components on 17 Dec). Jobs of other types send no sub-components and
-- are not affected.
--
-- Function only (no table change, no data change); signature and grants
-- unchanged.

CREATE OR REPLACE FUNCTION public.jw_clean_subcomponents(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
declare v_r jsonb; v_out jsonb := '[]'::jsonb; v_name text; v_unit text; v_q numeric; v_note text; v_price numeric;
begin
  if p is null or jsonb_typeof(p) <> 'array' then return '[]'::jsonb; end if;
  for v_r in select value from jsonb_array_elements(p) loop
    v_name := nullif(btrim(coalesce(v_r->>'name', '')), '');
    v_note := nullif(btrim(coalesce(v_r->>'note', '')), '');
    continue when v_name is null and nullif(btrim(coalesce(v_r->>'qty', '')), '') is null and v_note is null
      and nullif(btrim(coalesce(v_r->>'price', '')), '') is null;
    if v_name is null then raise exception 'Every sub-component needs a name'; end if;
    if length(v_name) > 80 then raise exception 'Sub-component name is too long: %', left(v_name, 30); end if;
    if length(v_note) > 120 then raise exception 'The note on % is too long — 120 letters at most', v_name; end if;
    v_unit := coalesce(nullif(btrim(v_r->>'unit'), ''), 'Pcs');
    if v_unit not in ('Pcs', 'Meter', 'Head') then raise exception 'Sub-component unit must be Pcs, Meter or Head'; end if;
    begin v_q := nullif(btrim(coalesce(v_r->>'qty', '')), '')::numeric;
    exception when others then raise exception 'Sub-component % needs a number', v_name; end;
    if v_q is null or v_q <= 0 then raise exception 'Sub-component % needs a quantity above 0', v_name; end if;
    if v_unit in ('Pcs', 'Head') and v_q <> trunc(v_q) then
      raise exception 'Sub-component % is in % — a whole number', v_name, case when v_unit = 'Head' then 'heads' else 'pieces' end;
    end if;
    if v_q <> round(v_q, 2) then raise exception 'Sub-component %: at most 2 decimals', v_name; end if;
    -- The price per unit (per pc, m or head) is required on every row (owner, 17 Dec 2026).
    begin v_price := nullif(btrim(coalesce(v_r->>'price', '')), '')::numeric;
    exception when others then raise exception 'Sub-component % needs a price in rupees', v_name; end;
    if v_price is null or v_price <= 0 then raise exception 'Sub-component % needs a price above 0', v_name; end if;
    if v_price <> round(v_price, 2) then raise exception 'Sub-component % price: at most 2 decimals', v_name; end if;
    if v_price > 1000000 then raise exception 'Sub-component % price is too large', v_name; end if;
    v_out := v_out || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('name', v_name, 'unit', v_unit, 'qty', trim_scale(v_q), 'price', trim_scale(v_price), 'note', v_note)));
  end loop;
  if jsonb_array_length(v_out) > 40 then raise exception 'At most 40 sub-components on one job'; end if;
  return v_out;
end $function$;
