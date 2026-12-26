-- Spare Parts — four spares typed in small letters now pair with their pieces.
--
-- WHY (owner, 26 Dec 2026, "Fix the 4 spares"): Matches and Complete pair a spare part with pieces of the
-- same SKU spelled exactly the same. Four spare rows were saved as drs22, drs23 (two) and NKB25-cream while
-- their pieces in Inventory are DRS22, DRS23 and NKB25-CREAM, so they never paired. Add Spare Part now saves
-- a SKU as its pieces spell it (#1507); this brings the four older rows in line.
--   · drs22 Top XS, drs23 Blouse XL and drs23 Pant XL: the SKU is spelled as their pieces spell it.
--   · NKB25-cream Dupatta N/A: that part already exists as NKB25-CREAM, out of stock and so hidden, and a
--     part is one row, so it cannot be renamed onto it. Its 1 piece moves there instead, with its location
--     and maker, the way Add restocks a hidden part, and the old row goes to 0. A history line on each
--     row records the move.
-- A row changes only if it still holds what was checked on 26 Dec; otherwise nothing changes at all.
-- An audit line records each change.

do $$
declare v_src record; v_dst record; v_n int;
begin
  update public.inventory_extras set sku = upper(sku), updated_at = now()
   where id in ('71a51206-8263-4b1b-a7bb-b72c4ba90c34', '181cc989-3c3d-4ff9-9bc5-e2e3f9bbfb4b', '35744857-f1de-4413-910f-e790e7e9a462')
     and sku in ('drs22', 'drs23');
  get diagnostics v_n = row_count;
  if v_n <> 3 then raise exception 'Spare parts changed since 26 Dec (% of 3 found) — nothing changed', v_n; end if;

  select id, quantity, location, manufacturer, notes into v_src from public.inventory_extras
   where id = '03f18691-cb54-4dd1-ada4-f7b250634157' and sku = 'NKB25-cream' for update;
  select id, quantity, notes into v_dst from public.inventory_extras
   where id = '7b7b7351-1779-4fee-ad0d-1032a11ae7e0' and sku = 'NKB25-CREAM' for update;
  if v_src.id is null or v_dst.id is null or v_src.quantity <> 1 or v_dst.quantity <> 0 then
    raise exception 'NKB25-CREAM spare parts changed since 26 Dec — nothing changed';
  end if;
  update public.inventory_extras
     set quantity = 1, location = v_src.location, manufacturer = v_src.manufacturer, notes = coalesce(v_dst.notes, v_src.notes), updated_at = now()
   where id = v_dst.id;
  update public.inventory_extras set quantity = 0, updated_at = now() where id = v_src.id;
  insert into public.inventory_extras_history (extra_id, action, quantity_change, quantity_after, reason) values
    (v_dst.id, 'added', 1, 1, 'Moved from the same part saved as NKB25-cream, so it pairs with its pieces (owner approved 26 Dec 2026)'),
    (v_src.id, 'removed', -1, 0, 'Moved to NKB25-CREAM, as its pieces spell it (owner approved 26 Dec 2026)');

  perform public.audit_write('inventory_extras', 'SKU_SPELLING_FIX', x.id, x.details, x.changes)
     from (values
       ('71a51206-8263-4b1b-a7bb-b72c4ba90c34', 'Spare part SKU drs22 → DRS22, as its pieces spell it — owner approved 26 Dec 2026', '{"sku": {"from": "drs22", "to": "DRS22"}}'::jsonb),
       ('181cc989-3c3d-4ff9-9bc5-e2e3f9bbfb4b', 'Spare part SKU drs23 → DRS23, as its pieces spell it — owner approved 26 Dec 2026', '{"sku": {"from": "drs23", "to": "DRS23"}}'::jsonb),
       ('35744857-f1de-4413-910f-e790e7e9a462', 'Spare part SKU drs23 → DRS23, as its pieces spell it — owner approved 26 Dec 2026', '{"sku": {"from": "drs23", "to": "DRS23"}}'::jsonb),
       ('03f18691-cb54-4dd1-ada4-f7b250634157', 'Spare part NKB25-cream: its 1 piece moved to NKB25-CREAM (same part, as its pieces spell it) — owner approved 26 Dec 2026', '{"quantity": {"from": 1, "to": 0}}'::jsonb),
       ('7b7b7351-1779-4fee-ad0d-1032a11ae7e0', 'Spare part NKB25-CREAM: 1 piece moved in from NKB25-cream — owner approved 26 Dec 2026', '{"quantity": {"from": 0, "to": 1}}'::jsonb)
     ) as x(id, details, changes);
end $$;
