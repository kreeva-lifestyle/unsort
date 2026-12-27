// One fabric, opened from the analysis: how much a month, from whom and at
// what rate, the rate over time, which designs and shades used it, what it
// was for, and the spellings counted as this fabric. A supplier row opens
// that supplier's sheet.
import { useState } from 'react';
import { T } from '../../../lib/theme';
import { BarList } from '../../ui/Charts';
import FabricSheet, { Block, Stats } from './FabricSheet';
import StackCols from './StackCols';
import ShareBar from './ShareBar';
import RateChart from './RateChart';
import { inr, meters, pct, rate, plural, monthLabel } from './fabricFormat';
import type { Analysis, FabricStat } from './fabricModel';
import type { Join } from './fabricMerge';

const SUP_COLORS = [T.vz1, T.vz2, T.vz3];
const REASON: Record<Join['reason'], string> = { spelling: 'spelling', colour: 'colour word', 'extra word': 'extra word', 'same fabric': 'same fabric' };

export default function FabricDetail({ f, a, color, nameOf, joins, onSupplier, onClose }: {
  f: FabricStat; a: Analysis; color: string; nameOf: (k: string) => string; joins: Join[];
  onSupplier: (key: string) => void; onClose: () => void;
}) {
  const n = a.months.length;
  const sups = [...f.suppliers].sort((x, y) => y[1].meters - x[1].meters);
  const supColor = new Map(sups.map(([k], i) => [k, SUP_COLORS[i] ?? T.vzOther]));
  const colorOf = (k: string) => supColor.get(k) ?? T.vzOther;
  const months = a.months.slice(-12);
  const [sel, setSel] = useState(months[months.length - 1]);
  const skus = [...f.skus].sort((x, y) => y[1] - x[1]);
  const shades = [...f.shades].sort((x, y) => y[1] - x[1]);
  const parts = [...f.parts].sort((x, y) => y[1] - x[1]);
  const [lead] = sups;
  return (
    <FabricSheet title={f.label} sub={`${meters(f.meters)} in ${plural(n, 'month')} · ${pct(f.meters, a.meters)}% of all fabric`} onClose={onClose}>
      <Stats items={[
        { label: 'A month', value: meters(f.meters / n), sub: `${pct(f.meters, a.meters)}% of all fabric` },
        { label: 'Average rate', value: f.rated ? rate(f.spend / f.rated) : '—', sub: f.rated ? `on the ${pct(f.rated, f.meters)}% of meters with a rate` : 'no rate on its orders' },
        { label: 'Spend on record', value: inr(f.spend), sub: `${meters(f.rated)} with a rate` },
        { label: 'Suppliers', value: String(sups.length), sub: lead ? `${nameOf(lead[0])} ${pct(lead[1].meters, f.meters)}%` : undefined },
      ]} />
      <Block label="Month by month" hint="Meters received each month. Tap a month">
        <StackCols height={96} selected={sel} onSelect={setSel}
          cols={months.map(m => ({ key: m, label: monthLabel(m, months[0].slice(0, 4) === months[months.length - 1].slice(0, 4)), parts: [{ key: f.key, label: f.label, value: f.months.get(m) ?? 0, color }] }))} />
        <div style={{ fontSize: 12, color: T.tx2, marginTop: 8 }}>{monthLabel(sel)}: <b style={{ fontFamily: T.mono, color: T.tx }}>{meters(f.months.get(sel) ?? 0)}</b> · {pct(f.months.get(sel) ?? 0, [...(a.byMonth.get(sel) ?? new Map<string, number>()).values()].reduce((t, v) => t + v, 0))}% of that month's fabric</div>
      </Block>
      <Block label="Suppliers" hint="Who it came from. Tap one for everything bought from them">
        <ShareBar onPick={onSupplier} parts={sups.map(([k, t]) => ({ key: k, label: nameOf(k), value: t.meters, color: colorOf(k),
          note: t.rated ? `${rate(t.spend / t.rated)} on average${t.rated < t.meters ? ` (rate on ${pct(t.rated, t.meters)}%)` : ''}` : 'no rate on the orders' }))} />
      </Block>
      <Block label="Rate over time" hint="Every order line of this fabric with a rate, by order date">
        <RateChart points={f.points} colorOf={colorOf} nameOf={nameOf} />
      </Block>
      {skus.length > 0 && (
        <Block label="Designs" hint={`${plural(skus.length, 'design')} used it`}>
          <BarList color={color} rows={skus.slice(0, 8).map(([k, v]) => ({ key: k, label: a.skuLabel.get(k) ?? k, value: v, valueText: meters(v), sub: `${pct(v, f.meters)}%` }))} />
          {skus.length > 8 && <div style={{ fontSize: 11, color: T.tx3, marginTop: 4 }}>+ {plural(skus.length - 8, 'more design')} · {meters(skus.slice(8).reduce((t, [, v]) => t + v, 0))}</div>}
        </Block>
      )}
      <Block label="Shades" hint={`${plural(shades.filter(([k]) => k).length, 'shade code')}, most bought first`}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {shades.slice(0, 12).map(([k, v]) => (
            <span key={k || '-'} style={{ fontSize: 11, color: T.tx2, background: T.glass2, border: `1px solid ${T.bd}`, borderRadius: 6, padding: '4px 8px' }}>
              {k || 'No shade'} · <span style={{ fontFamily: T.mono }}>{meters(v)}</span>
            </span>
          ))}
          {shades.length > 12 && <span style={{ fontSize: 11, color: T.tx3, padding: '4px 0' }}>+ {shades.length - 12} more</span>}
        </div>
      </Block>
      <Block label="What it was for" hint='The "For" on the order line'>
        {parts.map(([k, v]) => (
          <div key={k || '-'} style={{ display: 'flex', gap: 8, fontSize: 12, color: k ? T.tx2 : T.tx3, padding: '5px 0', borderTop: `1px solid ${T.bd}` }}>
            <span style={{ flex: 1, minWidth: 0 }}>{k || 'Not filled in'}</span>
            <span style={{ fontFamily: T.mono, color: T.tx }}>{meters(v)}</span><span style={{ fontFamily: T.mono, color: T.tx3, width: 40, textAlign: 'right' }}>{pct(v, f.meters)}%</span>
          </div>
        ))}
      </Block>
      {joins.length > 0 && (
        <Block label="Also counted as this fabric" hint="Other spellings on the orders, joined by the smart merge">
          {joins.map(j => (
            <div key={j.variant} style={{ display: 'flex', gap: 8, fontSize: 12, color: T.tx2, padding: '5px 0', borderTop: `1px solid ${T.bd}` }}>
              <span style={{ flex: 1, minWidth: 0 }}>{j.variant}</span><span style={{ color: T.tx3 }}>{REASON[j.reason]}</span>
              <span style={{ fontFamily: T.mono, color: T.tx }}>{meters(j.meters)}</span>
            </div>
          ))}
        </Block>
      )}
    </FabricSheet>
  );
}
