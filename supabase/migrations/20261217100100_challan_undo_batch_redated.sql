-- Cash Challan — one undo entered on 17 Dec moved to the day it takes back.
--
-- WHY (owner, 17 Dec 2026, "Fix both"): Bulk Pay batch BP-MXR6OSF8 (dated
-- 16 Dec) was undone a minute after it was entered and then entered again as
-- BP-MXR6S29D. The undo, BU-MXR6PZH7, was written by the old Undo Batch with
-- 17 Dec on its 8 reversal entries, so the Cash Book and the customer's
-- statement showed the payment twice on 16 Dec and a minus on 17 Dec. The 8
-- entries now carry 16 Dec, the day of the payment they take back, so 16 Dec
-- shows the payment once and 17 Dec nothing. Amounts, bills and balances do
-- not change, and none of these entries is in a cash handover (checked before
-- applying; the update also requires it). An audit line on each challan
-- involved records the change. Undo Batch itself was changed the same day
-- (20261217100000) so this cannot happen again.

update public.cash_challan_payments
   set payment_date = '2026-12-16'
 where batch_id = 'BU-MXR6PZH7' and is_reversal and payment_date = '2026-12-17' and handover_id is null;

select public.audit_write('cash_challan', 'PAYMENT_DATE_FIX', x.challan_id::text,
         'Undo BU-MXR6PZH7 (of batch BP-MXR6OSF8) re-dated from 17 Dec to 16 Dec, the day of the payment it takes back — owner approved 17 Dec 2026',
         jsonb_build_object('payment_date', jsonb_build_object('from', '2026-12-17', 'to', '2026-12-16')))
  from (select distinct challan_id from public.cash_challan_payments where batch_id = 'BU-MXR6PZH7') x;
