// "Who does it" on a step, for one person or several (owner, 7 Dec 2026:
// "we want to add multiple"). One name is the plain box it always was;
// "+ Add another" turns it into a list — a row per person with their planned
// and done pieces. The step's Done is then the total of the rows. Rows save
// when you leave a box.
import { useEffect, useState } from 'react';
import { T, S } from '../../lib/theme';
import { numericKeyDown } from '../../lib/numericInput';
import { peoplePatch, plannedSum } from './flowPeople';
import type { FlowPerson, FlowStep } from '../../types/flow';

type Row = { name: string; planned: string; done: string };
const toRows = (p: FlowPerson[]): Row[] => p.map(x => ({ name: x.name, planned: x.planned == null ? '' : String(x.planned), done: x.done ? String(x.done) : '' }));
const num = (v: string) => { const n = parseFloat(v); return isNaN(n) || n < 0 ? null : n; };
const toPeople = (r: Row[]): FlowPerson[] => r.map(x => ({ name: x.name, planned: num(x.planned), done: num(x.done) ?? 0 }));

export default function StepPeople({ step, word, names, onPatch }: {
  step: FlowStep;
  /** "tailor", "cutting master", "person". */
  word: string;
  /** Names used on other steps, offered while typing. */
  names: string[];
  onPatch: (patch: Partial<FlowStep>) => void;
}) {
  const [rows, setRows] = useState<Row[]>(toRows(step.people ?? []));
  useEffect(() => { setRows(toRows(step.people ?? [])); }, [step.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = (next: Row[]) => {
    const people = toPeople(next);
    if (JSON.stringify(peoplePatch(step, people).people) !== JSON.stringify(step.people ?? [])) onPatch(peoplePatch(step, people));
  };
  const set = (i: number, key: keyof Row, v: string) => setRows(rows.map((r, j) => (j === i ? { ...r, [key]: v } : r)));
  // The first "+ Add another" keeps the name already on the step as row one, with the whole batch as its share.
  const add = () => {
    const base = rows.length ? rows : [{ name: step.assignee ?? '', planned: step.qty_planned?.toString() ?? '', done: step.qty_done ? String(step.qty_done) : '' }];
    if (!rows.length) save(base); // the list takes over from the single name box straight away
    setRows([...base, { name: '', planned: '', done: '' }]);
  };
  const remove = (i: number) => { const next = rows.filter((_, j) => j !== i); setRows(next); save(next); };
  const planned = plannedSum(toPeople(rows));
  const off = planned != null && step.qty_planned != null && Math.abs(planned - Number(step.qty_planned)) > 0.0005;
  const box = { ...S.fInput, minWidth: 0 };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      {rows.length > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 58px 58px 36px', gap: 6, fontSize: 10, color: T.tx3 }}>
          <span>Name</span><span>Planned</span><span>Done</span><span />
        </div>
      )}
      {rows.map((r, i) => (
        <div key={i} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 58px 58px 36px', gap: 6, alignItems: 'center' }}>
          <input list="flow-people" value={r.name} aria-label={`Name of ${word} ${i + 1}`} placeholder="Name" onChange={e => set(i, 'name', e.target.value)} onBlur={() => save(rows)} style={box} />
          <input inputMode="decimal" value={r.planned} aria-label={`Planned for ${r.name || `${word} ${i + 1}`}`} onKeyDown={e => numericKeyDown(e)} onChange={e => set(i, 'planned', e.target.value)} onBlur={() => save(rows)} style={{ ...box, fontFamily: T.mono, padding: '8px 6px' }} />
          <input inputMode="decimal" value={r.done} aria-label={`Done by ${r.name || `${word} ${i + 1}`}`} onKeyDown={e => numericKeyDown(e)} onChange={e => set(i, 'done', e.target.value)} onBlur={() => save(rows)} style={{ ...box, fontFamily: T.mono, padding: '8px 6px' }} />
          <button type="button" onClick={() => remove(i)} aria-label={`Remove ${r.name || `${word} ${i + 1}`}`} style={{ ...S.btnGhost, minHeight: 36, padding: 0, fontSize: 16, lineHeight: 1 }}>&#215;</button>
        </div>
      ))}
      {off && <div style={{ fontSize: 11, color: T.yl }}>The shares add up to {planned}, the step plans {Number(step.qty_planned)}.</div>}
      <button type="button" onClick={add} style={{ ...S.btnGhost, alignSelf: 'flex-start', minHeight: 36 }}>+ Add another {word}</button>
      <datalist id="flow-people">{names.map(p => <option key={p} value={p} />)}</datalist>
    </div>
  );
}
