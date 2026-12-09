// What a fabric cost the last three times, for the receive sheet (owner,
// 9 Dec 2026: "also show graph of last 3 price for that particular fabric").
// po_rate_history() answers for every line of the order in one call: up to
// three earlier orders that priced the same fabric in the same unit, newest
// first — this vendor's own when it has any, else the other vendors'. The
// graph is an aid: when the look-up fails the sheet still works, the failure
// is logged and the line says so.
import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { logSwallowed } from '../../lib/errorLogger';

export interface RatePoint {
  rate: number; po_number: number; po_date: string | null; vendor_name: string;
  item_name: string; fabric_code: string | null;
  /** From the vendor of the order being received (false = another vendor's rate). */
  same_vendor: boolean;
}
type Row = RatePoint & { po_item_id: string; seq: number };

/** line id → its earlier rates, newest first. `byItem` is null while loading. */
export function useRateHistory(poId: string): { byItem: Record<string, RatePoint[]> | null; failed: boolean } {
  const [st, setSt] = useState<{ byItem: Record<string, RatePoint[]> | null; failed: boolean }>({ byItem: null, failed: false });
  useEffect(() => {
    let alive = true;
    supabase.rpc('po_rate_history', { p_po_id: poId }).then(({ data, error }) => {
      if (!alive) return;
      if (error) { logSwallowed('po: earlier rates of a fabric', error); setSt({ byItem: {}, failed: true }); return; }
      const by: Record<string, RatePoint[]> = {};
      for (const { po_item_id, seq: _seq, ...p } of ((data as Row[] | null) ?? []).slice().sort((a, b) => a.seq - b.seq)) (by[po_item_id] ??= []).push({ ...p, rate: Number(p.rate) });
      setSt({ byItem: by, failed: false });
    });
    return () => { alive = false; };
  }, [poId]);
  return st;
}
