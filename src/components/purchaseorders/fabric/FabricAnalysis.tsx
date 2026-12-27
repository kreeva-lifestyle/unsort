// Purchase Orders → Fabric analysis (owner, 27 Dec 2026: "Need option in PO
// for fabric analysis … think like a businessman and an analyst so a better
// decision can be taken for cost reduction and pricing pressure"). What
// fabric the business uses, from whom and at what rate, month by month, with
// "What to act on" up front. One read on open (two years); the period chips
// re-slice it on the phone. Names are smart-merged (fabricMerge.ts).
import { useCallback, useEffect, useMemo, useState } from 'react';
import { T, S } from '../../../lib/theme';
import { friendlyError } from '../../../lib/friendlyError';
import { useCrumb } from '../../../hooks/useBreadcrumb';
import Empty from '../../ui/Empty';
import { StatTile, TileLabel, TileBig, TileSub } from '../../ui/StatTile';
import { unitOf } from '../poStats';
import { loadFabricData, saveKeep, ROW_CAP, type FabricData } from './fabricData';
import { buildMerge } from './fabricMerge';
import { analyse, periodStart, PERIODS, type Period } from './fabricModel';
import { insightsOf } from './fabricInsights';
import FabricKpis from './FabricKpis';
import FabricInsightList from './FabricInsightList';
import FabricMonths from './FabricMonths';
import FabricLists from './FabricLists';
import FabricNames from './FabricNames';
import FabricDetail from './FabricDetail';
import SupplierDetail from './SupplierDetail';

const PERIOD_KEY = 'fabric-analysis-period';
const readPeriod = (): Period => { try { const v = localStorage.getItem(PERIOD_KEY); return PERIODS.some(p => p.key === v) ? (v as Period) : '6'; } catch { return '6'; } };
const SERIES = [T.vz1, T.vz2, T.vz3];
const grid: React.CSSProperties = { display: 'grid', gridTemplateColumns: 'minmax(0, 3fr) minmax(0, 2fr)', gap: 10, marginBottom: 10, alignItems: 'start' };

export default function FabricAnalysis({ onBack, canEdit, addToast }: { onBack: () => void; canEdit: boolean; addToast: (m: string, t?: string) => void }) {
  useCrumb('Fabric analysis');
  const [data, setData] = useState<FabricData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [period, setPeriod] = useState<Period>(readPeriod);
  const [fab, setFab] = useState<string | null>(null);
  const [sup, setSup] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const load = useCallback(() => { setError(null); loadFabricData().then(setData, e => setError(friendlyError(e))); }, []);
  useEffect(() => { load(); }, [load]);

  const keep = useMemo(() => new Set(data?.keep ?? []), [data]);
  const merge = useMemo(() => (data ? buildMerge(data.receipts.filter(r => unitOf(r.unit) === 'm').map(r => ({ raw: r.name, meters: r.qty })), keep) : null), [data, keep]);
  // Chart colours follow the fabric, not its rank in the period: the three bought most over the two years.
  const palette = useMemo(() => {
    const m = new Map<string, number>();
    if (data && merge) for (const r of data.receipts) if (unitOf(r.unit) === 'm') { const k = merge.familyOf(r.name); m.set(k, (m.get(k) ?? 0) + r.qty); }
    return new Map([...m].sort((x, y) => y[1] - x[1]).slice(0, 3).map(([k], i) => [k, SERIES[i]]));
  }, [data, merge]);
  const a = useMemo(() => (data && merge ? analyse(data.receipts, data.lines, merge, periodStart(period), new Date(), keep) : null), [data, merge, period, keep]);
  const nameOf = useCallback((k: string) => a?.suppliers.find(s => s.key === k)?.name ?? 'Supplier', [a]);
  const insights = useMemo(() => (a ? insightsOf(a, nameOf) : []), [a, nameOf]);
  const labelOf = (k: string) => merge?.label(k) ?? k;

  const choose = (p: Period) => { setPeriod(p); try { localStorage.setItem(PERIOD_KEY, p); } catch { /* the choice just isn't remembered */ } };
  const onKeep = async (name: string, apart: boolean) => {
    if (!data || saving) return;
    const next = apart ? [...new Set([...data.keep, name])] : data.keep.filter(k => k !== name);
    setSaving(true);
    try { await saveKeep(next); setData({ ...data, keep: next }); addToast(apart ? `${labelOf(name)} is kept apart now` : `${labelOf(name)} is merged again`, 'success'); }
    catch (e) { addToast(friendlyError(e), 'error'); }
    finally { setSaving(false); }
  };
  const openSup = (k: string) => { setFab(null); setSup(k); };
  const openFab = (k: string) => { setSup(null); setFab(k); };
  const fStat = fab ? a?.fabrics.find(f => f.key === fab) : undefined;
  const sStat = sup ? a?.suppliers.find(s => s.key === sup) : undefined;

  return (
    <div className="page-pad" style={{ fontFamily: T.sans, color: T.tx, padding: '14px 16px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12, flexWrap: 'wrap' }}>
        <button type="button" className="touch44" onClick={onBack} style={S.btnGhost}>&#8592; Purchase Orders</button>
        <div style={{ minWidth: 0, flex: '1 1 220px' }}>
          <h1 style={{ fontFamily: T.sora, fontSize: 16, fontWeight: 700, margin: 0 }}>Fabric analysis</h1>
          <div style={{ fontSize: 12, color: T.tx3 }}>What fabric you use, from whom, at what rate, and where to save</div>
        </div>
      </div>
      <div role="radiogroup" aria-label="Months to look at" style={{ display: 'flex', gap: 6, marginBottom: 12, flexWrap: 'wrap' }}>
        {PERIODS.map(p => (
          <button key={p.key} type="button" role="radio" aria-checked={period === p.key} className="touch44" onClick={() => choose(p.key)}
            style={{ ...(period === p.key ? S.btnPrimary : S.btnGhost), flex: '1 1 0', maxWidth: 140 }}>{p.label}</button>
        ))}
      </div>
      {error && (
        <div role="alert" style={{ ...S.errorBox, display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10, fontSize: 12 }}>
          <span style={{ flex: 1 }}>{error}</span><button type="button" className="touch44" onClick={load} style={{ ...S.btnDanger, ...S.btnSm }}>Retry</button>
        </div>
      )}
      {!data && !error && (
        <div className="po-stats" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 10 }}>
          {['Fabric received', 'Most used', 'Spend on record', 'Suppliers'].map(l => (
            <StatTile key={l}><TileLabel>{l}</TileLabel><TileBig ready={false} value="" color={T.tx3} /><TileSub ready={false} text="" /></StatTile>
          ))}
          <div style={{ gridColumn: '1 / -1', fontSize: 12, color: T.tx3 }}>Reading two years of fabric orders…</div>
        </div>
      )}
      {data && !a && <Empty icon="box" title="No fabric received in these months" message="Pick a longer period, or receive fabric on a purchase order." />}
      {a && merge && (<>
        <FabricKpis a={a} topColor={palette.get(a.fabrics[0].key) ?? T.ac2} />
        {/* Phone: one column in this order. Computer: what to act on on the left, the figures on the right. */}
        <div className="po-viz" style={grid}>
          <FabricInsightList items={insights} onFabric={openFab} onSupplier={openSup} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
            <FabricMonths a={a} palette={palette} labelOf={labelOf} />
            <FabricLists a={a} onFabric={openFab} onSupplier={openSup} />
          </div>
        </div>
        <FabricNames joins={merge.joins} supplierJoins={a.supplierJoins} codes={a.codes} keep={data?.keep ?? []} labelOf={labelOf}
          canEdit={canEdit} saving={saving} onKeep={onKeep} />
        {data?.capped && <div style={{ fontSize: 11, color: T.tx3 }}>Only the latest {ROW_CAP.toLocaleString('en-IN')} deliveries or order lines are counted.</div>}
      </>)}
      {a && fStat && <FabricDetail f={fStat} a={a} color={palette.get(fStat.key) ?? T.ac2} nameOf={nameOf} joins={merge?.joins.filter(j => j.family === fStat.key) ?? []} onSupplier={openSup} onClose={() => setFab(null)} />}
      {a && sStat && <SupplierDetail s={sStat} a={a} onFabric={openFab} onClose={() => setSup(null)} />}
    </div>
  );
}
