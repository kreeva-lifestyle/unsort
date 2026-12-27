-- Product Costing — label the lines of every existing sheet Fabric, Material
-- or Jobwork.
--
-- WHY (owner, 27 Dec 2026: "Auto select existing sub component from those
-- three for existing product cost"): since #1519 a sheet's lines are
-- labelled when the sheet is saved (costingKinds.ts). The 27 sheets saved
-- before that had no labels until someone saved them again. This writes the
-- labels those same rules give, worked out once on today's data: the owner's
-- purchase orders and job types, the words in the name, and the unit, as
-- listed below by line name and unit. "SUPER MUL" in Pcs is the one line the
-- rules could not place; it is labelled Fabric as an AI guess ("ai"), like
-- the costing-kinds helper would.
--
-- Only lines with no label get one (kindBy 'auto' or 'ai'); a label the owner
-- chose ("user") is never touched, and nothing else on a sheet changes. Every
-- label can be changed on the sheet, and a change is learned for that name.
-- updated_at is left as it is: the sheets' content did not change. The stitch
-- rate history trigger only records a changed stitch rate, so it adds nothing.
with map(name, unit, kind, by_whom) as (values
  ('BANARASI', 'Meter', 'fabric', 'auto'), ('BELLO', 'Meter', 'fabric', 'auto'), ('BUTTERFLY NET', 'Meter', 'fabric', 'auto'),
  ('FLUTE', 'Meter', 'fabric', 'auto'), ('GEORGETTE', 'Meter', 'fabric', 'auto'), ('GOLDMINE', 'Meter', 'fabric', 'auto'),
  ('GOLDMINE', 'Pcs', 'fabric', 'auto'), ('JUTE', 'Meter', 'fabric', 'auto'), ('KAALANJARI TISSUE BUTTI', 'Meter', 'fabric', 'auto'),
  ('KAALANJARI TISSUE PLAIN', 'Meter', 'fabric', 'auto'), ('LINING', 'Meter', 'fabric', 'auto'), ('LINING', 'Pcs', 'fabric', 'auto'),
  ('MANTHAN', 'Meter', 'fabric', 'auto'), ('MOSS', 'Meter', 'fabric', 'auto'), ('POLYSTER NET', 'Meter', 'fabric', 'auto'),
  ('SALSA BUTTI', 'Meter', 'fabric', 'auto'), ('SATIN', 'Meter', 'fabric', 'auto'), ('SUPER MUL', 'Meter', 'fabric', 'auto'),
  ('SUPER MUL', 'Pcs', 'fabric', 'ai'),
  ('CAN-CAN', 'Pcs', 'material', 'auto'), ('CAN-CAN/CANVAS', 'Pcs', 'material', 'auto'), ('CUPS', 'Pcs', 'material', 'auto'),
  ('ELASTIC/CANVAS/ZIP', 'Pcs', 'material', 'auto'), ('HANDWORK-MATERIAL', 'Pcs', 'material', 'auto'), ('LACE', 'Meter', 'material', 'auto'),
  ('LACE', 'Pcs', 'material', 'auto'), ('LACE PINK', 'Meter', 'material', 'auto'), ('LATKAN', 'Pcs', 'material', 'auto'),
  ('PACKING BAG', 'Pcs', 'material', 'auto'), ('PINK LACE', 'Meter', 'material', 'auto'), ('PIPING', 'Meter', 'material', 'auto'),
  ('READYMADE GALA', 'Pcs', 'material', 'auto'), ('READYMADE WHITE LACE', 'Pcs', 'material', 'auto'), ('SOMASA LACE', 'Meter', 'material', 'auto'),
  ('THREAD', 'Pcs', 'material', 'auto'), ('ZIP', 'Pcs', 'material', 'auto'),
  ('CUTTING', 'Pcs', 'jobwork', 'auto'), ('CUTWORK', 'Pcs', 'jobwork', 'auto'), ('FOIL PRINTING', 'Meter', 'jobwork', 'auto'),
  ('FUSING', 'Pcs', 'jobwork', 'auto'), ('HANDWORK', 'Pcs', 'jobwork', 'auto'), ('HANDWORK-HAND STITCH', 'Pcs', 'jobwork', 'auto'),
  ('IRONING COST', 'Pcs', 'jobwork', 'auto'), ('JOBWORK', 'Pcs', 'jobwork', 'auto'), ('POSITION PRINT', 'Meter', 'jobwork', 'auto'),
  ('STITCHING', 'Pcs', 'jobwork', 'auto')
)
update public.costing_products p
   set components = (
     select jsonb_agg(c || jsonb_build_object('subs', (
              select coalesce(jsonb_agg(case
                       when s ? 'kind' then s
                       when m.kind is null then s
                       else s || jsonb_build_object('kind', m.kind, 'kindBy', m.by_whom) end order by si), '[]'::jsonb)
                from jsonb_array_elements(c->'subs') with ordinality as x(s, si)
                left join map m on m.name = upper(regexp_replace(btrim(s->>'name'), '\s+', ' ', 'g')) and m.unit = s->>'unit'))
            order by ci)
       from jsonb_array_elements(p.components) with ordinality as y(c, ci))
 where jsonb_array_length(p.components) > 0
   and exists (select 1 from jsonb_array_elements(p.components) c, jsonb_array_elements(c->'subs') s where not (s ? 'kind'));
