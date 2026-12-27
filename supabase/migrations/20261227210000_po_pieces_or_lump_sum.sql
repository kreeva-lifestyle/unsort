-- Purchase Orders — "For how many pcs" or Lump sum, never both.
--
-- WHY (owner, 27 Dec 2026: "Both cant be selected either how many pcs or
-- lumpsum is allowed in PO"): a lump-sum order is priced as a whole, so a
-- piece count beside it only confuses the per-piece numbers (the costing
-- card, "Use … for N pcs", the Price Projector). The PO form now clears and
-- locks the piece count when Lump sum is switched on and saves no count with
-- it; this rule makes the database refuse the pair too, so an older copy of
-- the app still open on a phone cannot save it either.
--
-- Data: checked on 27 Dec 2026 — no order has both (22 lump-sum orders, all
-- without a piece count), so adding the rule changes no row.
--
-- The app words the refusal itself (friendlyError matches the rule's name).

alter table public.purchase_orders
  add constraint po_pieces_or_lump_sum check (not (lump_sum and for_pieces is not null));
