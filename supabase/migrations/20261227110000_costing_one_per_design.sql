-- Product Costing — one costing per design, however the SKU is typed.
--
-- WHY (owner, 27 Dec 2026): "Make sure product costing should not have
-- duplicate SKU. Show error that product costing is already added."
--
-- costing_products already refused the same SKU typed in another case or
-- with spaces around it (costing_products_sku_key on upper(btrim(sku))).
-- "MLC75" beside "MLC-75", or "DRS 200" beside "DRS200", still went through,
-- while the rest of the app reads a SKU on letters and digits only
-- (po_sku_history, skuKey): those are the same design. This index refuses
-- them too. The screen says so as soon as the SKU is typed (costingDupes.ts);
-- the index is the backstop for a sheet someone else saved meanwhile.
--
-- Checked before: 27 sheets, no two share a SKU on letters and digits, so the
-- index builds without changing any row. costing_products_sku_key stays as
-- it is: everything it refuses, this one refuses too.

create unique index if not exists costing_products_sku_letters_key
  on public.costing_products (regexp_replace(upper(sku), '[^A-Z0-9]', '', 'g'));
