// Job work orders the Price Projector reads as EVIDENCE for a costing sheet's
// Jobwork lines (owner, 27 Dec 2026: lines labelled Fabric / Material /
// Jobwork are compared with the matching kind of order). One query per tool
// open, last 12 months, cancelled jobs and jobs with no rate left out.
import { supabase } from '../../../lib/supabase';

export interface JobLine { jw: number; sku: string | null; type: string; rate: number; unit: string | null; vendor: string; date: string | null }

export async function loadJobLines(): Promise<{ lines: JobLine[]; error: unknown }> {
  const since = new Date(Date.now() - 365 * 86400000).toISOString().slice(0, 10);
  const { data, error } = await supabase.from('jobwork_orders')
    .select('jw_number, sku, job_type, rate, qty_unit, vendor_name, job_date')
    .neq('status', 'cancelled').gt('rate', 0).gte('job_date', since)
    .order('job_date', { ascending: false }).limit(500);
  if (error) return { lines: [], error };
  const lines = ((data ?? []) as { jw_number: number; sku: string | null; job_type: string | null; rate: number | string; qty_unit: string | null; vendor_name: string | null; job_date: string | null }[])
    .map(r => ({ jw: r.jw_number, sku: r.sku, type: (r.job_type || '').trim(), rate: Number(r.rate), unit: r.qty_unit, vendor: (r.vendor_name || '').trim(), date: r.job_date }))
    .filter(l => l.type && l.rate > 0);
  return { lines, error: null };
}
