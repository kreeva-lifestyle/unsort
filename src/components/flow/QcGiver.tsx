// "Given by" on a QC receipt: tapped, never typed (owner, 9 Dec 2026, "smart
// map": a user must not be able to enter a name that can cause trouble later).
// The choices are the people this pipeline already knows: the tailors who were
// given the tapped piece (each with what is still to come), the pipeline's job
// workers, and the store. A typed name with one wrong letter used to land on
// nobody's card and slip past the tailor's limit.
import { T, S } from '../../lib/theme';
import { sameName } from './flowQcGivers';

const chip = (on: boolean): React.CSSProperties => ({ ...S.btnGhost, ...S.btnSm, minHeight: 36, borderRadius: 999, padding: '6px 12px', fontSize: 11, ...(on ? { border: `1px solid ${T.ac}`, color: T.ac2, background: T.ac3 } : {}) });

export default function QcGiver({ tailors, workers, store, value, onPick }: {
  /** The tailors who can have given it, each with a tail such as " · 14 to come". */
  tailors: { name: string; tail: string }[];
  /** Who does the pipeline's job work steps. */
  workers: string[];
  store: string;
  value: string;
  onPick: (name: string) => void;
}) {
  const one = (name: string, text: string) => (
    <button key={name} type="button" role="radio" aria-checked={sameName(name, value)} onClick={() => onPick(name)} style={chip(sameName(name, value))}>{text}</button>
  );
  return (
    <div>
      <span style={S.fLabel}>Given by</span>
      <div role="radiogroup" aria-label="Given by" style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {tailors.map(t => one(t.name, `${t.name}${t.tail}`))}
        {workers.map(w => one(w, `${w} · job work`))}
        {one(store, store)}
      </div>
      {tailors.length + workers.length === 0 && <div style={{ fontSize: 11, color: T.tx3, lineHeight: 1.5, marginTop: 4 }}>
        Tailors come from the Stitching cards and job workers from the job work steps. Until one of them has this piece, it can only be taken from the store.</div>}
    </div>
  );
}
