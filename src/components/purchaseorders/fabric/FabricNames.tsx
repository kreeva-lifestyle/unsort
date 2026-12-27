// Names merged: what the smart merge counted as one, with its reason, so the
// owner can see it and keep two names apart if they really are different
// (saved for everyone in fabric_name_merges). Names kept apart can be merged
// again. A shade code typed as a fabric name is listed too.
import { T, S } from '../../../lib/theme';
import { TileLabel, TileHint, tileCard } from '../../ui/StatTile';
import { cleanName, type Join } from './fabricMerge';
import { meters } from './fabricFormat';

const REASON: Record<Join['reason'], string> = { spelling: 'spelling', colour: 'colour word', 'extra word': 'extra word', 'same fabric': 'same fabric' };
const line: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 10, padding: '6px 0', borderTop: `1px solid ${T.bd}` };
/** One name: what it is, what it went into and why on two lines; the button on the right. */
const Row = ({ name, into, note, action }: { name: string; into?: string; note: string; action: React.ReactNode }) => (
  <div style={line}>
    <div style={{ flex: 1, minWidth: 0, fontSize: 12 }}>
      <div style={{ color: T.tx, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}{into && <span style={{ color: T.tx3 }}> &#8594; {into}</span>}</div>
      <div style={{ fontSize: 11, color: T.tx3 }}>{note}</div>
    </div>
    {action}
  </div>
);

export default function FabricNames({ joins, supplierJoins, codes, keep, labelOf, canEdit, saving, onKeep }: {
  joins: Join[]; supplierJoins: { variant: string; into: string }[]; codes: { name: string; meters: number }[]; keep: string[];
  labelOf: (fam: string) => string; canEdit: boolean; saving: boolean; onKeep: (name: string, apart: boolean) => void;
}) {
  if (!joins.length && !supplierJoins.length && !keep.length && !codes.length) return null;
  const btn = (name: string, apart: boolean) => canEdit && (
    <button type="button" className="touch44" disabled={saving} onClick={() => onKeep(name, apart)}
      style={{ ...S.btnGhost, ...S.btnSm, fontSize: 11, flexShrink: 0, pointerEvents: saving ? 'none' : 'auto', opacity: saving ? 0.5 : 1 }}>
      {apart ? 'Keep apart' : 'Merge again'}
    </button>
  );
  return (
    <div style={{ ...tileCard, marginBottom: 10 }}>
      <TileLabel>Names merged</TileLabel>
      <TileHint gap={6}>The smart merge counts different spellings of one fabric or supplier as one. If two are really different, keep them apart</TileHint>
      {joins.map(j => <Row key={`f:${j.variant}`} name={labelOf(j.variant)} into={labelOf(j.family)} note={`${REASON[j.reason]} · ${meters(j.meters)}`} action={btn(j.variant, true)} />)}
      {supplierJoins.map(j => <Row key={`s:${j.variant}`} name={j.variant} into={j.into} note="supplier name" action={btn(cleanName(j.variant), true)} />)}
      {keep.map(k => <Row key={`k:${k}`} name={labelOf(k)} note="kept apart" action={btn(k, false)} />)}
      {codes.map(c => <Row key={`c:${c.name}`} name={`"${c.name}"`} note={`a code typed as the fabric name · ${meters(c.meters)}`} action={null} />)}
    </div>
  );
}
