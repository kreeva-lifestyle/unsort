-- Jobwork — "Head" as a third unit for embroidery sub-components.
--
-- WHY (owner, 16 Dec 2026: "Sub component also have unit named Head. Kindly
-- add that"). Sub-components could be counted only in Pcs or Meter. Head is
-- a count, so like Pcs it takes whole numbers. jw_clean_subcomponents (the
-- check behind save_jobwork_order) now accepts Pcs, Meter or Head; nothing
-- else changes.
--
-- Function only (no table change, no data change); signature and grants
-- unchanged.

CREATE OR REPLACE FUNCTION public.jw_clean_subcomponents(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
declare v_r jsonb; v_out jsonb := '[]'::jsonb; v_name text; v_unit text; v_q numeric; v_note text;
begin
  if p is null or jsonb_typeof(p) <> 'array' then return '[]'::jsonb; end if;
  for v_r in select value from jsonb_array_elements(p) loop
    v_name := nullif(btrim(coalesce(v_r->>'name', '')), '');
    v_note := nullif(btrim(coalesce(v_r->>'note', '')), '');
    continue when v_name is null and nullif(btrim(coalesce(v_r->>'qty', '')), '') is null and v_note is null;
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
    v_out := v_out || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('name', v_name, 'unit', v_unit, 'qty', trim_scale(v_q), 'note', v_note)));
  end loop;
  if jsonb_array_length(v_out) > 40 then raise exception 'At most 40 sub-components on one job'; end if;
  return v_out;
end $function$;
