-- Flow — a linked step's "who does it" is the order's contact.
--
-- WHY: owner, 9 Dec 2026, on the job work step's "Who does it" box: "You need
-- to load list of contact who have been linked for that design number. Only
-- those name should be shown. … User cannot enter name manually anything over
-- there. This is called smart map." A purchase order or job work step that is
-- linked to an order already knows who does it: the order's vendor. Until now
-- the name was a typed box beside the link and could say something else.
--
-- HOW
--   flow_link_vendor() gives the vendor of the linked order.
--   flow_step_link_guard (migration 20261209100000) now also writes that name
--   onto the step on every save, next to Done and the status.
--   The two order-side triggers also fire when an order's vendor name changes.
--   The steps that are linked today take their order's vendor now.
-- A step with no order linked is not touched: the screen offers the contacts
-- that have orders for the pipeline's design, and nothing can be typed.
--
-- Functions and triggers only; no table or column changes.

create or replace function public.flow_link_vendor(p_po uuid, p_jw uuid)
returns text
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select nullif(btrim(o.vendor_name), '') from purchase_orders o where o.id = p_po),
    (select nullif(btrim(j.vendor_name), '') from jobwork_orders j where p_po is null and j.id = p_jw))
$$;
revoke all on function public.flow_link_vendor(uuid, uuid) from public, anon, authenticated;

create or replace function public.flow_step_link_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare v record; v_vendor text;
begin
  if new.po_id is null and new.jobwork_order_id is null then return new; end if;
  select * into v from public.flow_link_state(new.po_id, new.jobwork_order_id);
  if not found then return new; end if;
  new.qty_done := greatest(v.done, 0);
  if new.status is distinct from v.status then
    new.status := v.status;
    new.stuck_reason := null; new.stuck_note := null; new.stuck_by := null; new.stuck_at := null;
  end if;
  v_vendor := public.flow_link_vendor(new.po_id, new.jobwork_order_id);
  if v_vendor is not null then new.assignee := v_vendor; end if;
  return new;
end $$;
revoke all on function public.flow_step_link_guard() from public, anon, authenticated;

create or replace trigger flow_link_touch after update of status, vendor_name on public.purchase_orders
  for each row when (old.status is distinct from new.status or old.vendor_name is distinct from new.vendor_name)
  execute function public.flow_link_touch();
create or replace trigger flow_link_touch after update of status, vendor_name on public.jobwork_orders
  for each row when (old.status is distinct from new.status or old.vendor_name is distinct from new.vendor_name)
  execute function public.flow_link_touch();

-- The steps that are linked today take their order's vendor now.
update public.flow_steps set updated_at = now() where po_id is not null or jobwork_order_id is not null;
