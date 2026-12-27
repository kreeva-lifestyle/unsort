// One supplier, opened from the analysis: everything bought from them, what
// share of each fabric they hold (the leverage in a rate talk), their rates
// first and latest, how fast and how fully they deliver. A fabric row opens
// that fabric's sheet.
import { useState } from 'react';
import { T } from '../../../lib/theme';
import { BarList } from '../../ui/Charts';
import FabricSheet, { Block, Stats } from './FabricSheet';
import StackCols from './StackCols';
import { inr, meters, pct, rate, plural, monthLabel, day } from './fabricFormat';
import type { Analysis, SupplierStat } from './fabricModel';

export default function SupplierDetail({ s, a, onFabric, onClose }: { s: SupplierStat; a: Analysis; onFabric: (key: string) => void; onClose: () => void }) {
  const n = a.months.length;
  const fabs = [...s.fabrics].sort((x, y) => y[1].meters - x[1].meters);
  const fab = (k: string) => a.fabrics.find(f => f.key === k);
  const months = a.months.slice(-12);
  const [sel, setSel] = useState(months[months.length - 1]);
  const filled = s.ordered > 0 ? pct(s.received, s.ordered) : null;
  // Their rate per fabric, first order against the latest one.
  const rates = fabs.flatMap(([k]) => {
    const ps = (fab(k)?.points ?? []).filter(p => p.supplier === s.key);
    return ps.length ? [{ k, first: ps[0], last: ps[ps.length - 1], count: ps.length }] : [];
  });
  return (
    <FabricSheet title={s.name} sub={`${meters(s.meters)} in ${plural(n, 'month')} · ${pct(s.meters, a.meters)}% of all fabric${s.handTyped ? ' · typed by hand, not in Contacts' : ''}`} onClose={onClose}>
      <Stats items={[
        { label: 'A month', value: meters(s.meters / n), sub: `${plural(fabs.length, 'fabric')}` },
        { label: 'Spend on record', value: inr(s.spend), sub: s.rated ? `on the ${pct(s.rated, s.meters)}% of meters with a rate` : 'no rate on their orders' },
        { label: 'Days to deliver', value: s.leadDays === null ? '—' : String(s.leadDays), sub: s.leadOrders ? `order to first delivery, ${plural(s.leadOrders, 'order')}` : 'no delivered order in these months' },
        { label: 'Delivered', value: filled === null ? '—' : `${filled}%`, sub: filled === null ? 'no finished order yet' : `${meters(s.received)} of ${meters(s.ordered)} ordered, finished orders` },
      ]} />
      <Block label="Fabrics from them" hint="Their share of each fabric you bought: the bigger it is, the more your business is worth to them. Tap a fabric">
        <BarList color={T.ac2} onPick={onFabric} rows={fabs.map(([k, t]) => {
          const f = fab(k);
          return { key: k, label: f?.label ?? k, value: t.meters, valueText: meters(t.meters), pick: !!f,
            sub: [f ? `${pct(t.meters, f.meters)}% of your ${f.label}` : '', t.rated ? rate(t.spend / t.rated) : 'no rate'].filter(Boolean).join(' · ') };
        })} />
      </Block>
      <Block label="Month by month" hint="Meters received from them each month. Tap a month">
        <StackCols height={96} selected={sel} onSelect={setSel}
          cols={months.map(m => ({ key: m, label: monthLabel(m, months[0].slice(0, 4) === months[months.length - 1].slice(0, 4)), parts: [{ key: s.key, label: s.name, value: s.months.get(m) ?? 0, color: T.ac2 }] }))} />
        <div style={{ fontSize: 12, color: T.tx2, marginTop: 8 }}>{monthLabel(sel)}: <b style={{ fontFamily: T.mono, color: T.tx }}>{meters(s.months.get(sel) ?? 0)}</b></div>
      </Block>
      <Block label="Their rates" hint="First order with a rate against the latest, per fabric">
        {rates.length === 0 && <div style={{ fontSize: 11, color: T.tx3 }}>None of their order lines carries a rate yet.</div>}
        {rates.map(r => {
          const up = r.last.rate - r.first.rate;
          return (
            <div key={r.k} style={{ display: 'flex', alignItems: 'baseline', gap: 8, fontSize: 12, color: T.tx2, padding: '6px 0', borderTop: `1px solid ${T.bd}`, flexWrap: 'wrap' }}>
              <span style={{ flex: '1 1 120px', minWidth: 0, color: T.tx }}>{fab(r.k)?.label ?? r.k}</span>
              <span style={{ fontFamily: T.mono }}>{r.count > 1 ? `${rate(r.first.rate)} → ` : ''}<b style={{ color: T.tx }}>{rate(r.last.rate)}</b></span>
              <span style={{ fontSize: 11, color: up > 0 ? T.re : up < 0 ? T.gr : T.tx3, whiteSpace: 'nowrap' }}>
                {r.count < 2 ? `once, ${day(r.last.date)}` : up === 0 ? 'no change' : `${up > 0 ? '▲ up' : '▼ down'} ${pct(Math.abs(up), r.first.rate)}% since ${day(r.first.date)}`}
              </span>
            </div>
          );
        })}
      </Block>
    </FabricSheet>
  );
}
