-- Jobwork — a note on each embroidery sub-component.
--
-- WHY (owner, 16 Dec 2026: "Add notes for each sub component and for that
-- each sub component show in PDF also"). A sub-component was a name, a unit
-- and a number; the embroiderer also needs a word on each one (thread
-- colour, placement, which panel). jw_clean_subcomponents, which checks the
-- rows save_jobwork_order stores in jobwork_orders.subcomponents, now keeps
-- an optional "note" on each row: trimmed, at most 120 characters, left out
-- when blank. A row with only a note (no name) is refused instead of being
-- ignored without a word. Older rows have no note and stay as they are;
-- jw_embroidery_memory already hands back whole rows, so the next job of
-- the design offers last time's notes too.
--
-- Function only (no table change, no data change); its signature, grants
-- and the other checks are unchanged.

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
    if v_unit not in ('Pcs', 'Meter') then raise exception 'Sub-component unit must be Pcs or Meter'; end if;
    begin v_q := nullif(btrim(coalesce(v_r->>'qty', '')), '')::numeric;
    exception when others then raise exception 'Sub-component % needs a number', v_name; end;
    if v_q is null or v_q <= 0 then raise exception 'Sub-component % needs a quantity above 0', v_name; end if;
    if v_unit = 'Pcs' and v_q <> trunc(v_q) then raise exception 'Sub-component % is in pieces — a whole number', v_name; end if;
    if v_q <> round(v_q, 2) then raise exception 'Sub-component %: at most 2 decimals', v_name; end if;
    v_out := v_out || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('name', v_name, 'unit', v_unit, 'qty', trim_scale(v_q), 'note', v_note)));
  end loop;
  if jsonb_array_length(v_out) > 40 then raise exception 'At most 40 sub-components on one job'; end if;
  return v_out;
end $function$;
