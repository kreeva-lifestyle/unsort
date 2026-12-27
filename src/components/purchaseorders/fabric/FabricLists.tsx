// Every fabric and every supplier, most meters first, in one hue (one
// series, so no legend). Each row opens its sheet. Eight each at first.
import { useState } from 'react';
import { T, S } from '../../../lib/theme';
import { BarList } from '../../ui/Charts';
import { TileLabel, TileHint, tileCard } from '../../ui/StatTile';
import { meters, pct, rate, plural } from './fabricFormat';
import type { Analysis } from './fabricModel';

const FIRST = 8;

function More({ n, all, onToggle, what }: { n: number; all: boolean; onToggle: () => void; what: string }) {
  if (n <= FIRST) return null;
  return <button type="button" className="touch44" onClick={onToggle} style={{ ...S.btnGhost, marginTop: 8 }}>{all ? 'Show fewer' : `Show all ${n} ${what}`}</button>;
}

export default function FabricLists({ a, onFabric, onSupplier }: { a: Analysis; onFabric: (k: string) => void; onSupplier: (k: string) => void }) {
  const [allF, setAllF] = useState(false), [allS, setAllS] = useState(false);
  const fabrics = a.fabrics.map(f => ({ key: f.key, label: f.label, value: f.meters, valueText: meters(f.meters), pick: true,
    sub: [`${pct(f.meters, a.meters)}%`, f.rated ? rate(f.spend / f.rated) : ''].filter(Boolean).join(' · ') }));
  const suppliers = a.suppliers.map(s => ({ key: s.key, label: s.name, value: s.meters, valueText: meters(s.meters), pick: true,
    sub: `${pct(s.meters, a.meters)}% · ${plural(s.fabrics.size, 'fabric')}` }));
  return (<>
    <div style={tileCard}>
      <TileLabel>Fabrics</TileLabel>
      <TileHint gap={6}>Meters received, share and average rate. Tap a fabric for its suppliers, rates and designs</TileHint>
      <BarList rows={allF ? fabrics : fabrics.slice(0, FIRST)} color={T.ac2} onPick={onFabric} />
      <More n={fabrics.length} all={allF} onToggle={() => setAllF(v => !v)} what="fabrics" />
    </div>
    <div style={tileCard}>
      <TileLabel>Suppliers</TileLabel>
      <TileHint gap={6}>Meters received, share and fabrics. Tap a supplier for rates and delivery</TileHint>
      <BarList rows={allS ? suppliers : suppliers.slice(0, FIRST)} color={T.ac2} onPick={onSupplier} />
      <More n={suppliers.length} all={allS} onToggle={() => setAllS(v => !v)} what="suppliers" />
    </div>
  </>);
}
