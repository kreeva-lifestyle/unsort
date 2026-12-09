// "Who does it" on a step, for one person or several (owner, 7 Dec 2026:
// "we want to add multiple"). One name is the plain box it always was;
// "+ Add another" turns it into a list — a card per person with their
// planned and done pieces. The step's Done is then the total of the cards.
//
// A design with sizes (owner, same day: "size if multiple then it is
// necessary to select while giving in stitching or cutting; if single then
// auto load"): cutting and stitching always show the list, each card carries
// a size, and it opens filled from the pipeline's size plan — one card for
// each size. Several sizes: a card is not saved until its size is chosen.
// One size: it is filled in. Cards save when you leave a box.
//
// A design made of several pieces (owner, later that day: "add component in
// cutting and stitching"): each card can also say which piece — lehenga,
// blouse, dupatta — or stay on "Whole set". When cards name different
// pieces, the step's Done is the smallest piece total.
import { useEffect, useRef, useState } from 'react';
import { T, S } from '../../lib/theme';
import { numericKeyDown } from '../../lib/numericInput';
import { peoplePatch, byComponent } from './flowPeople';
import { bySize, type SizeLot } from './flowSizes';
import PersonPick, { PickNotes } from './PersonPick';
import type { FlowPerson, FlowStep } from '../../types/flow';

type Row = { name: string; component: string; size: string; planned: string; done: string };
const toRows = (p: FlowPerson[]): Row[] => p.map(x => ({ name: x.name, component: x.component ?? '', size: x.size ?? '', planned: x.planned == null ? '' : String(x.planned), done: x.done ? String(x.done) : '' }));
const num = (v: string) => { const n = parseFloat(v); return isNaN(n) || n < 0 ? null : n; };
const toPeople = (r: Row[]): FlowPerson[] => r.map(x => ({ name: x.name, planned: num(x.planned), done: num(x.done) ?? 0, size: x.size || null, component: x.component || null }));

export default function StepPeople({ step, word, names, pick, only, byName, sizes, parts, plan, onPatch }: {
  step: FlowStep;
  /** "tailor", "cutting master", "person". */
  word: string;
  /** Names used on other steps, offered while typing. */
  names: string[];
  /** Cutting and stitching: the Flow people who do this work. The name is then picked from them, never typed. */
  pick?: string[] | null;
  /** Cutting with one cutting master on the floor: his name, which a new card starts with. */
  only?: string;
  /** Cutting and stitching: the floor finds the work by the name on the card. */
  byName?: boolean;
  /** The design's sizes when this step is given out by size (cutting, stitching); empty otherwise. */
  sizes: string[];
  /** The pieces one set is made of (LEHENGA, BLOUSE…); empty when not known. */
  parts: string[];
  /** The pipeline's size plan — what the list opens with. */
  plan: SizeLot[];
  onPatch: (patch: Partial<FlowStep>) => void;
}) {
  const one = sizes.length === 1 ? sizes[0] : '';
  const dflt = step.assignee ?? only ?? '';
  const first = (): Row => ({ name: dflt, component: '', size: one, planned: step.qty_planned?.toString() ?? '', done: step.qty_done ? String(step.qty_done) : '' });
  // Nothing saved yet on a sized step: one card for each size of the plan (shown, not saved until something is typed).
  const seed = (): Row[] => (step.people?.length ? toRows(step.people)
    : !sizes.length ? (parts.length > 1 ? [first()] : [])
    : plan.length ? plan.map(l => ({ name: dflt, component: '', size: l.size ?? '', planned: String(l.qty), done: '' })) : [first()]);
  const [rows, setRows] = useState<Row[]>(seed);
  useEffect(() => { setRows(seed()); }, [step.id, sizes.join('|'), parts.join('|')]); // eslint-disable-line react-hooks/exhaustive-deps
  // The cards also change from outside this box (an entry from the floor fills Done, a reload): show that, but never
  // re-read what this box has just saved itself — that would drop a card still being added.
  const sig = JSON.stringify(step.people ?? []);
  const own = useRef(sig);
  useEffect(() => { if (sig !== own.current) { own.current = sig; setRows(seed()); } }, [sig]); // eslint-disable-line react-hooks/exhaustive-deps
  const filled = (r: Row) => !!(r.name.trim() || r.planned || r.done);
  const needSize = sizes.length > 1 ? rows.filter(r => filled(r) && !r.size) : [];
  const save = (next: Row[]) => {
    if (sizes.length > 1 && next.some(r => filled(r) && !r.size)) return; // the red line under the cards says why
    const people = toPeople(next.map(r => (one && !r.size ? { ...r, size: one } : r)));
    const patch = peoplePatch(step, people), next_ = JSON.stringify(patch.people);
    if (next_ !== sig) { own.current = next_; onPatch(patch); }
  };
  const set = (i: number, key: keyof Row, v: string, now = false) => { const next = rows.map((r, j) => (j === i ? { ...r, [key]: v } : r)); setRows(next); if (now) save(next); };
  // The first "+ Add another" keeps the name already on the step as card one, with the whole batch as its share.
  const add = () => {
    const base = rows.length ? rows : [first()];
    if (!rows.length) save(base); // the list takes over from the single name box straight away
    setRows([...base, { name: only ?? '', component: '', size: one, planned: '', done: '' }]);
  };
  const remove = (i: number) => { const next = rows.filter((_, j) => j !== i); setRows(next); save(next); };
  // Each piece is planned in full: the cards of one component should add up to the step's plan.
  const off = step.qty_planned == null ? [] : byComponent(toPeople(rows)).filter(g => g.planned != null && Math.abs(g.planned - Number(step.qty_planned)) > 0.0005);
  const inList = (c: string) => !c || parts.includes(c);
  // The size line adds every card together, so it is left out once cards name different pieces.
  const split = sizes.length && !rows.some(r => r.component) ? bySize(rows.filter(r => r.size && num(r.planned)).map(r => ({ size: r.size, qty: num(r.planned) ?? 0 })), sizes) : '';
  const box = { ...S.fInput, minWidth: 0 };
  const numBox = { ...box, fontFamily: T.mono, padding: '8px 6px' };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      {rows.map((r, i) => {
        const who = r.name || `${word} ${i + 1}`;
        return (
          <div key={i} style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: 8, border: `1px solid ${sizes.length > 1 && filled(r) && !r.size ? T.re : T.bd}`, borderRadius: 8 }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 36px', gap: 6 }}>
              {pick
                ? <PersonPick value={r.name} names={pick} auto={!!only} blank={`Choose the ${word}`} label={`Name of ${word} ${i + 1}`} onChange={v => set(i, 'name', v, true)} style={{ ...box, padding: '8px 6px' }} />
                : <input list="flow-people" value={r.name} aria-label={`Name of ${word} ${i + 1}`} placeholder={`Name of the ${word}`} onChange={e => set(i, 'name', e.target.value)} onBlur={() => save(rows)} style={box} />}
              <button type="button" onClick={() => remove(i)} aria-label={`Remove ${who}`} style={{ ...S.btnGhost, minHeight: 36, padding: 0, fontSize: 16, lineHeight: 1 }}>&#215;</button>
            </div>
            {(parts.length > 0 || r.component || sizes.length > 1) && <div style={{ display: 'grid', gridTemplateColumns: (parts.length > 0 || r.component) && sizes.length > 1 ? 'minmax(0, 1.6fr) minmax(0, 1fr)' : 'minmax(0, 1fr)', gap: 6 }}>
              {(parts.length > 0 || r.component) && <select value={r.component} aria-label={`Component for ${who}`} onChange={e => set(i, 'component', e.target.value, true)} style={{ ...box, padding: '8px 6px' }}>
                <option value="">Whole set</option>{parts.map(c => <option key={c} value={c}>{c}</option>)}{!inList(r.component) && <option value={r.component}>{r.component}</option>}
              </select>}
              {sizes.length > 1 && <select value={r.size} aria-label={`Size for ${who}`} onChange={e => set(i, 'size', e.target.value, true)} style={{ ...box, padding: '8px 6px' }}>
                <option value="">Size…</option>{sizes.map(s => <option key={s} value={s}>{s}</option>)}
              </select>}
            </div>}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 6 }}>
              <input inputMode="decimal" value={r.planned} placeholder="Planned" aria-label={`Planned for ${who}`} onKeyDown={e => numericKeyDown(e)} onChange={e => set(i, 'planned', e.target.value)} onBlur={() => save(rows)} style={numBox} />
              <input inputMode="decimal" value={r.done} placeholder="Done" aria-label={`Done by ${who}`} onKeyDown={e => numericKeyDown(e)} onChange={e => set(i, 'done', e.target.value)} onBlur={() => save(rows)} style={numBox} />
            </div>
          </div>
        );
      })}
      {pick && rows.length > 0 && <PickNotes names={pick} used={rows.map(r => r.name)} word={word} open={step.kind === 'cutting'} byName={byName} />}
      {needSize.length > 0 && <div style={{ fontSize: 11, color: T.re }}>Choose the size on the red card{needSize.length === 1 ? '' : 's'} — nothing is saved until then.</div>}
      {one && rows.length > 0 && <div style={{ fontSize: 11, color: T.tx3 }}>One size for this design: {one}.</div>}
      {split && <div style={{ fontSize: 11, color: T.tx3 }}>Given out by size: {split}</div>}
      {off.map(g => <div key={g.name} style={{ fontSize: 11, color: T.yl }}>{g.name ? `${g.name}: the shares` : 'The shares'} add up to {g.planned}, the step plans {Number(step.qty_planned)}.</div>)}
      {toPeople(rows).filter(p => p.planned != null && p.done > p.planned).map((p, i) => <div key={i} style={{ fontSize: 11, color: T.yl }}>{[p.name || word, p.component, p.size].filter(Boolean).join(' · ')}: {p.done} done is {Math.round((p.done - (p.planned ?? 0)) * 1000) / 1000} more than the {p.planned} planned.</div>)}
      <button type="button" onClick={add} style={{ ...S.btnGhost, alignSelf: 'flex-start', minHeight: 36 }}>+ Add another {word}</button>
      <datalist id="flow-people">{names.map(p => <option key={p} value={p} />)}</datalist>
    </div>
  );
}
