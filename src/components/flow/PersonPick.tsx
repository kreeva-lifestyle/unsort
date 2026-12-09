// Who cuts or stitches is picked from Flow people (owner, 9 Dec 2026: "Even
// after entering names of cutting master and tailor it's not showing in
// dropdown. Make sure it cannot unless floor person are added"). The floor
// screens find a person's jobs by this name, so it must be one of the names
// in Flow → Floor setup → Flow people, and of the right kind (a cutting master
// for Cutting, a tailor for Stitching): nothing can be typed here. A name that
// was typed before and is not on the list stays shown, marked, until another
// is chosen. Cutting has no "any cutting master" choice (owner, 9 Dec 2026:
// "remove any cutting master. If floor has only one cutting master auto
// select"): with one cutting master on the list his name stands by itself.
import type { CSSProperties } from 'react';
import { T } from '../../lib/theme';

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
/** A name on a card that no active Flow person of this kind carries. */
export const notListed = (value: string, names: string[]) => !!value.trim() && !names.some(n => same(n, value));

export default function PersonPick({ id, value, names, blank, label, onChange, style, auto }: {
  id?: string;
  value: string;
  /** The active Flow people of the kind this step needs. */
  names: string[];
  /** What the empty choice says: "Any cutting master", "Choose the tailor". */
  blank: string;
  label: string;
  onChange: (name: string) => void;
  style: CSSProperties;
  /** Cutting, on an open pipeline: with one name on the list there is nothing to choose — it is shown, and there is no empty choice. */
  auto?: boolean;
}) {
  const hit = names.find(n => same(n, value));
  const lone = !!auto && names.length === 1;
  return (
    <select id={id} value={hit ?? (value.trim() ? value : lone ? names[0] : '')} aria-label={label} onChange={e => onChange(e.target.value)} style={style}>
      {!lone && <option value="">{blank}</option>}
      {notListed(value, names) && <option value={value}>{value} · not listed</option>}
      {names.map(n => <option key={n} value={n}>{n}</option>)}
    </select>
  );
}

/** Under the picker: where the names come from when there are none, and what a name that is not on the list means. */
export function PickNotes({ names, used, word, open, byName = true }: {
  names: string[]; used: string[]; word: string;
  /** Cutting: a card with no name is open to everyone on the list. */
  open?: boolean;
  /** Cutting and stitching: the floor finds the work by this name. QC and ready stock show to everyone of that kind. */
  byName?: boolean;
}) {
  const odd = [...new Set(used.filter(v => notListed(v, names)).map(v => v.trim()))];
  const line: CSSProperties = { fontSize: 11, lineHeight: 1.5 };
  if (!names.length) return <div style={{ ...line, color: odd.length ? T.yl : T.tx3 }}>No {word} in Flow people yet{odd.length && byName ? ', so this work shows on nobody’s phone' : ''}. Add the name in Flow → Floor setup → Flow people, then pick it here.</div>;
  return (<>
    {odd.map(n => <div key={n} style={{ ...line, color: T.yl }}>{n} is not a {word} in Flow people{byName ? ', so this work shows on nobody’s phone' : ''}. Add the name in Floor setup → Flow people, or pick another.</div>)}
    {open && names.length > 1 && used.some(v => !v.trim()) && <div style={{ ...line, color: T.tx3 }}>No name chosen: that work shows on every {word}’s phone.</div>}
  </>);
}
