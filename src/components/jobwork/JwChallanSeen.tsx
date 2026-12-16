// "This challan number is already entered" on the jobwork Receive box, as
// for purchase orders (POChallanSeen): as the jobworker's challan / invoice
// number is typed, their earlier receipts are asked for it. A note, never a
// block — one challan can cover several jobs, entered one at a time. The
// look-up is a hint: if it fails, receiving goes on without it.
import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { T, alpha } from '../../lib/theme';
import { logSwallowed } from '../../lib/errorLogger';
import { shortDate } from './jobworkModel';

interface Seen { entry_date: string; jobwork_orders: { jw_number: number } | { jw_number: number }[] | null }

export default function JwChallanSeen({ vendor, no }: { vendor: string; no: string }) {
  const [seen, setSeen] = useState<{ jw: number; date: string }[]>([]);
  const v = no.trim();
  useEffect(() => {
    setSeen([]);
    if (!v || !vendor.trim()) return;
    let alive = true;
    const t = window.setTimeout(() => {
      supabase.from('jobwork_entries').select('entry_date, jobwork_orders!inner(jw_number)')
        .eq('kind', 'in').eq('jobwork_orders.vendor_name', vendor).ilike('challan_no', v.replace(/[\\%_]/g, '\\$&'))
        .order('entry_date', { ascending: false }).limit(5)
        .then(({ data, error }) => {
          if (!alive) return;
          if (error) { logSwallowed('jobwork challan already entered', error); return; }
          setSeen(((data ?? []) as unknown as Seen[]).map(r => ({ jw: (Array.isArray(r.jobwork_orders) ? r.jobwork_orders[0] : r.jobwork_orders)?.jw_number ?? 0, date: r.entry_date })));
        });
    }, 450);
    return () => { alive = false; window.clearTimeout(t); };
  }, [v, vendor]);
  if (!seen.length) return null;
  return (
    <div role="status" style={{ marginTop: 6, background: alpha(T.yl, 0.08), border: `1px solid ${alpha(T.yl, 0.25)}`, borderRadius: 6, padding: '8px 10px', fontSize: 11, lineHeight: 1.5, color: T.yl }}>
      Challan <b style={{ fontFamily: T.mono }}>{v}</b> is already entered for {vendor} — {seen.map(s => `JW #${s.jw} (${shortDate(s.date)})`).join(', ')}. Check this is not the same delivery typed twice.
    </div>
  );
}
