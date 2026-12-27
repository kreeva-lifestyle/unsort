// Cash Challan analytics — the top 10 SKUs of the period (owner, 27 Dec 2026:
// "show which are the top 10 sku for the given period. Ignore size."). One
// call to challan_top_skus, which adds a design's sizes together (DRS177-XS
// + DRS177-M = DRS177) and nets returns off, like Net Revenue above. Ranked
// by pieces or by value, switched on the phone; each row says how its pieces
// split by size. It follows the applied date range, not the boxes being typed.
import { useCallback, useEffect, useState } from 'react';
import { T, S } from '../../lib/theme';
import { supabase } from '../../lib/supabase';
import { friendlyError } from '../../lib/friendlyError';
import { BarList } from '../ui/Charts';

interface Row { sku: string; pcs: number; value: number; sizes: { size: string; pcs: number }[] }
interface Top { by_pcs: Row[]; by_value: Row[]; sku_count: number; total_pcs: number; total_value: number }
type By = 'pcs' | 'value';
const inr = (v: number) => '₹' + Math.round(v).toLocaleString('en-IN');
const pcsText = (n: number) => `${n.toLocaleString('en-IN')} pc${n === 1 ? '' : 's'}`;

export default function ChallanTopSkus({ from, to }: { from: string; to: string }) {
  const [top, setTop] = useState<Top | null>(null);
  const [error, setError] = useState('');
  const [by, setBy] = useState<By>('pcs');
  const load = useCallback(async () => {
    setError('');
    // The day boundaries on the phone's own calendar, as the figures above use.
    const { data, error: e } = await supabase.rpc('challan_top_skus', {
      p_from: new Date(from + 'T00:00:00').toISOString(), p_to: new Date(to + 'T23:59:59').toISOString(),
    });
    if (e) { setError(friendlyError(e)); return; }
    setTop(data as Top);
  }, [from, to]);
  useEffect(() => { load(); }, [load]);

  const rows = !top ? [] : by === 'pcs' ? top.by_pcs : top.by_value;
  const card: React.CSSProperties = { background: 'rgba(255,255,255,0.02)', border: `1px solid ${T.bd}`, borderRadius: 8, overflow: 'hidden', marginTop: 14 };
  return (
    <div style={card}>
      <div style={{ padding: '8px 12px', borderBottom: `1px solid ${T.bd}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 10, fontWeight: 600, color: T.tx3, textTransform: 'uppercase', letterSpacing: 1 }}>Top 10 SKUs — sizes added together</div>
          {top && top.sku_count > 0 && <div style={{ fontSize: 9, color: T.tx3, marginTop: 2 }}>{top.sku_count} SKU{top.sku_count === 1 ? '' : 's'} sold · {pcsText(top.total_pcs)} · {inr(top.total_value)} · returns taken off</div>}
        </div>
        <div role="radiogroup" aria-label="Rank by" style={{ display: 'flex', gap: 4 }}>
          {(['pcs', 'value'] as By[]).map(b => (
            <button key={b} type="button" role="radio" aria-checked={by === b} className="touch44" onClick={() => setBy(b)}
              style={{ ...(by === b ? S.btnPrimary : S.btnGhost), ...S.btnSm, fontSize: 11 }}>{b === 'pcs' ? 'By pieces' : 'By value'}</button>
          ))}
        </div>
      </div>
      <div style={{ padding: '4px 12px 8px' }}>
        {error ? (
          <div role="alert" style={{ ...S.errorBox, display: 'flex', alignItems: 'center', gap: 8, margin: '8px 0' }}>
            <span style={{ flex: 1 }}>{error}</span>
            <button type="button" className="touch44" onClick={load} style={{ ...S.btnDanger, ...S.btnSm }}>Retry</button>
          </div>
        ) : !top ? <div style={{ padding: 16, textAlign: 'center', color: T.tx3, fontSize: 11 }}>Loading…</div>
          : rows.length === 0 ? <div style={{ padding: 16, textAlign: 'center', color: T.tx3, fontSize: 11 }}>No items sold in this date range</div>
          : <BarList color={T.ac2} rows={rows.map((r, i) => ({
              key: r.sku, label: `${i + 1}. ${r.sku}`, value: by === 'pcs' ? r.pcs : r.value,
              valueText: by === 'pcs' ? pcsText(r.pcs) : inr(r.value),
              sub: [by === 'pcs' ? inr(r.value) : pcsText(r.pcs), r.sizes.map(s => `${s.size} ${s.pcs}`).join(' · ')].filter(Boolean).join(' · '),
            }))} />}
      </div>
    </div>
  );
}
