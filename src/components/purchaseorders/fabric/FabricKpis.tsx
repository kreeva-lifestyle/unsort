// The four figures at the top of the fabric analysis: how much came in,
// the fabric used most, the money on record (with how much of the fabric
// carries a rate, so the rupees are never read as the whole bill), and how
// spread the buying is across suppliers.
import { T } from '../../../lib/theme';
import { Meter } from '../../ui/Charts';
import { StatTile, TileLabel, TileBig, TileSub } from '../../ui/StatTile';
import { inr, meters, pct, rate, plural, monthLabel } from './fabricFormat';
import type { Analysis } from './fabricModel';

export default function FabricKpis({ a, topColor }: { a: Analysis; topColor: string }) {
  const n = a.months.length, top = a.fabrics[0], sup = a.suppliers[0];
  const top3 = a.suppliers.slice(0, 3).reduce((t, s) => t + s.meters, 0);
  const pieces = a.otherUnits.map(u => `${Math.round(u.qty).toLocaleString('en-IN')} ${u.unit}`).join(', ');
  const cover = pct(a.rated, a.meters);
  return (
    <div className="po-stats" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 10, marginBottom: 10 }}>
      <StatTile>
        <TileLabel>Fabric received</TileLabel>
        <TileBig ready value={meters(a.meters)} color={T.tx} tail={`${meters(a.perMonth)} a month`} />
        <TileSub ready text={`${plural(n, 'month')}, ${monthLabel(a.months[0])} to ${monthLabel(a.months[n - 1])}${pieces ? ` · plus ${pieces} bought by the piece` : ''}`} />
      </StatTile>
      <StatTile>
        <TileLabel>Most used</TileLabel>
        <TileBig ready value={top.label} color={T.tx} tail={`${pct(top.meters, a.meters)}% of all fabric`} />
        <Meter value={top.meters} max={a.meters} color={topColor} title={`${top.label}: ${pct(top.meters, a.meters)}% of all fabric`} />
        <TileSub ready text={`${meters(top.meters)} · ${meters(top.meters / n)} a month`} />
      </StatTile>
      <StatTile>
        <TileLabel>Spend on record</TileLabel>
        <TileBig ready value={inr(a.spend)} color={T.tx} tail={`on the ${cover}% of meters with a rate`} />
        <Meter value={a.rated} max={a.meters} color={T.gr} title={`${cover}% of the meters carry a rate on their order`} />
        <TileSub ready text={a.rated ? `${rate(a.spend / a.rated)} on average${cover < 100 ? ' · no rate on the rest' : ''}` : 'no rate typed on the orders yet'} />
      </StatTile>
      <StatTile>
        <TileLabel>Suppliers</TileLabel>
        <TileBig ready value={String(a.suppliers.length)} color={T.tx} tail={`${sup.name} has ${pct(sup.meters, a.meters)}%`} />
        <Meter value={sup.meters} max={a.meters} color={T.ac2} title={`${sup.name}: ${pct(sup.meters, a.meters)}% of all fabric`} />
        <TileSub ready text={`the top ${Math.min(3, a.suppliers.length)} hold ${pct(top3, a.meters)}% of the meters`} />
      </StatTile>
    </div>
  );
}
