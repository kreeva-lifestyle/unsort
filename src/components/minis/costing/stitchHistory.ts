// The stitch rate history of one costing sheet (owner, 19 Dec 2026): every
// change of a component's stitch rate, recorded by the database when the sheet
// is saved (costing_stitch_rate_history, trigger costing_stitch_rate_log).
// Read once per sheet, oldest first, and again after each save.
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../../lib/supabase';
import type { CostingStitchRateHistory } from '../../../types/database';

export type StitchChange = Pick<CostingStitchRateHistory, 'component' | 'old_rate' | 'new_rate' | 'is_start' | 'changed_by_name' | 'created_at'>;
const COLS = 'component, old_rate, new_rate, is_start, changed_by_name, created_at';

export interface StitchHistory {
  /** undefined while it loads. */
  all: StitchChange[] | undefined;
  failed: boolean;
  /** Read again: called after a save, which is when the database records a change. */
  reload: () => void;
}

/** productId undefined (a sheet not saved yet): there is nothing to read. */
export function useStitchHistory(productId: string | undefined): StitchHistory {
  const [all, setAll] = useState<StitchChange[] | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!productId) { setAll([]); setFailed(false); return; }
    let live = true;
    supabase.from('costing_stitch_rate_history').select(COLS).eq('costing_product_id', productId)
      .order('created_at').limit(500)
      .then(({ data, error }) => {
        if (!live) return;
        setFailed(!!error);
        if (!error) setAll((data ?? []) as StitchChange[]);
      });
    return () => { live = false; };
  }, [productId, tick]);
  const reload = useCallback(() => setTick(t => t + 1), []);
  return { all, failed, reload };
}

/** One component's changes, matched by name as the database matches them (lower case, trimmed). */
export const changesOf = (all: StitchChange[] | undefined, name: string): StitchChange[] | undefined => {
  const k = name.trim().toLowerCase();
  return all?.filter(c => c.component.trim().toLowerCase() === k);
};
