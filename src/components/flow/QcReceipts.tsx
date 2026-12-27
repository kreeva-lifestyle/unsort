// "Received at QC" on a QC step. The set's components come from the master
// sheet for the SKU (LEHENGA · BLOUSE · DUPATTA) and can be changed here.
// To record a hand-over: tap the component(s) that came, say who gave them
// and how many. Who gave them is tapped, never typed (QcGiver): when one
// tailor alone was given that piece his name is chosen by itself. A tailor
// cannot hand in more than his card says, and what is still to come from him
// is shown before and after each receipt (owner, 9 Dec 2026; flowQcGivers.ts).
// A piece is added to the set from the names the master sheet uses, not typed. QcSummary below shows the
// whole sets, what is short and who gave what. The step's Done is the number
// of whole sets — the database keeps it; onLocal() shows it on the canvas
// straight away.
import { useEffect, useMemo, useState } from 'react';
import { flowUnit } from './flowModel';
import { T, S } from '../../lib/theme';
import { friendlyError } from '../../lib/friendlyError';
import { useProductCatalog, resolveSku } from '../../hooks/useProductCatalog';
import ConfirmModal, { useConfirm } from '../ui/ConfirmModal';
import { listQc, addQc, removeQc, qcStats, stepAfterQc, comp } from './flowQc';
import { stockNames, todayIST, fmtDate } from './flowStock';
import QcSummary from './QcSummary';
import QcToCome from './QcToCome';
import QcGiver from './QcGiver';
import { giversFor, sharesOf, sharesFor, tailorsOn, jobWorkers, overShare, comeLine, sameName, STORE } from './flowQcGivers';
import SizeQty from './SizeQty';
import { useSkuSizes, sizeLots, type SizeDraft } from './flowSizes';
import type { FlowStep, FlowQcReceipt } from '../../types/flow';

const chip = (on: boolean): React.CSSProperties => ({ ...S.btnGhost, ...S.btnSm, minHeight: 36, borderRadius: 999, padding: '6px 12px', fontSize: 11, ...(on ? { border: `1px solid ${T.ac}`, color: T.ac2, background: T.ac3 } : {}) });

export default function QcReceipts({ step, sku, steps, onPatch, onLocal, onHas, addToast }: {
  step: FlowStep;
  sku: string | null;
  /** The pipeline's steps: the Stitching cards say which tailor was given which piece, and how many. */
  steps: FlowStep[];
  /** Save a change to the step (its component list). */
  onPatch: (patch: Partial<FlowStep>) => void;
  /** Show what the database already did to the step (Done = whole sets). */
  onLocal: (patch: Partial<FlowStep>) => void;
  onHas: (has: boolean) => void;
  addToast: (m: string, t?: string) => void;
}) {
  const [rows, setRows] = useState<FlowQcReceipt[] | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  const [picked, setPicked] = useState<string[]>([]);
  const [f, setF] = useState({ giver: '', date: todayIST(), note: '', more: '' });
  const [touched, setTouched] = useState(false);   // the name was typed or tapped: it is not replaced
  const [qty, setQty] = useState<SizeDraft>({});
  const sz = useSkuSizes(sku);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const { ask, modalProps } = useConfirm();
  const { index } = useProductCatalog();
  const set = step.components ?? [];
  const unit = flowUnit(step.unit) || 'pcs';

  const show = (next: FlowQcReceipt[]) => { setRows(next); onHas(next.length > 0); void stockNames(next).then(n => setNames(p => ({ ...p, ...n }))); };
  useEffect(() => {
    let alive = true;
    listQc(step.id).then(r => { if (alive) show(r); }).catch(e => { if (alive) { setRows([]); setError(friendlyError(e)); } });
    return () => { alive = false; };
  }, [step.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // A step with no set yet takes the master sheet's components for the SKU.
  const master = (sku ? resolveSku(index, sku)?.product.includes ?? [] : []).map(comp).filter(Boolean);
  const masterKey = master.join('|');
  useEffect(() => { if (!set.length && master.length) onPatch({ components: [...new Set(master)] }); }, [step.id, masterKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Who can have given what is picked: the tailors who were given it (one alone = chosen by itself), the pipeline's
  // job workers, the store. Before a piece is tapped, every tailor on the cards is offered.
  const cands = picked.length ? giversFor(steps, rows ?? [], picked, sz.sizes) : [];
  const tailors = picked.length ? cands.map(c => ({ name: c.name, tail: c.shares.length === 1 && c.shares[0].left != null ? ` · ${c.shares[0].left} to come` : '' }))
    : tailorsOn(steps).map(name => ({ name, tail: '' }));
  const workers = jobWorkers(steps);
  const auto = !touched && cands.length === 1 ? cands[0].name : '';
  // Only a name that is one of the choices counts: one kept from the last receipt is let go when it no longer fits.
  const giver = auto || [...tailors.map(t => t.name), ...workers, STORE].find(n => sameName(n, f.giver)) || '';
  // What the giver was given of each picked piece: the limit, and what is still to come from him.
  const mine = sharesFor(steps, rows ?? [], picked, giver, sz.sizes);

  const saveSet = (next: string[]) => { onPatch({ components: next }); onLocal(stepAfterQc(step, next, rows ?? [])); };
  // The names a piece can have: this design's, the ones on the cards, then every piece name the master sheet uses.
  const known = useMemo(() => [...new Set((index?.all ?? []).flatMap(p => p.includes.map(comp)).filter(Boolean))].sort(), [index]);
  const onCards = steps.filter(s => s.kind === 'cutting' || s.kind === 'stitching').flatMap(s => (s.people ?? []).map(c => comp(c.component || ''))).filter(Boolean);
  const addable = [...new Set([...master, ...onCards, ...known])].filter(c => !set.includes(c));
  const addComponent = (name = f.more) => {
    const c = comp(name);
    if (c && !set.includes(c)) saveSet([...set, c]);
    if (c && !picked.includes(c)) setPicked([...picked, c]);
    setF({ ...f, more: '' });
  };
  const tap = (c: string) => {
    if (editing) { saveSet(set.filter(x => x !== c)); setPicked(picked.filter(x => x !== c)); return; }
    setPicked(picked.includes(c) ? picked.filter(x => x !== c) : [...picked, c]);
  };
  const add = async () => {
    const lots = sizeLots(qty), total = Math.round(lots.reduce((s, l) => s + l.qty, 0) * 1000) / 1000;
    if (!picked.length) { setError('Tap the component that came in.'); return; }
    if (!giver.trim()) { setError('Tap who gave them.'); return; }
    if (!lots.length) { setError(sz.sizes.length ? 'Enter how many came in, under each size.' : 'Enter how many came in.'); return; }
    if (!f.date || f.date > todayIST()) { setError('The date cannot be in the future.'); return; }
    const over = mine.map(sh => overShare(sh, lots)).find(Boolean);   // the database's own check, said before the save
    if (over) { setError(over); return; }
    setError(''); setSaving(true);
    try {
      const added = await addQc(step, { components: picked, giver, lots, date: f.date, note: f.note });
      const next = [...(rows ?? []), ...added].sort((a, b) => a.entry_date.localeCompare(b.entry_date) || a.created_at.localeCompare(b.created_at));
      show(next); onLocal(stepAfterQc(step, set, next));
      const left = picked.length === 1 ? sharesFor(steps, next, picked, giver, sz.sizes)[0]?.left : null;
      setPicked([]); setQty({}); setF({ giver, date: todayIST(), note: '', more: '' }); setTouched(false);
      addToast(`${total} ${unit} of ${picked.join(' + ')} received from ${giver.trim()}${left != null ? ` · ${left} still to come from ${giver.trim()}` : ''}`, 'success');
    } catch (e) { setError(friendlyError(e)); addToast(friendlyError(e), 'error'); } finally { setSaving(false); }
  };
  const remove = async (r: FlowQcReceipt) => {
    if (!await ask({ title: 'Remove this receipt?', message: `${Number(r.qty)} ${unit} of ${r.component}${r.giver ? ` from ${r.giver}` : ''} on ${fmtDate(r.entry_date)} will no longer be counted.`, confirmLabel: 'Remove', danger: true })) return;
    try {
      await removeQc(r.id);
      const next = (rows ?? []).filter(x => x.id !== r.id);
      show(next); onLocal(next.length ? stepAfterQc(step, set, next) : { qty_done: 0 });
      addToast('Receipt removed', 'success');
    } catch (e) { addToast(friendlyError(e), 'error'); }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <span style={{ ...S.fLabel, marginBottom: 0 }}>Received at QC</span>
        <button type="button" onClick={() => setEditing(!editing)} style={{ ...S.btnGhost, ...S.btnSm, minHeight: 32 }}>{editing ? 'Done' : 'Change the set'}</button>
      </div>
      <div style={{ fontSize: 11, color: T.tx3, lineHeight: 1.5 }}>{editing ? 'Tap a component to take it out of the set, or add one below.' : set.length ? 'Tap what came in — more than one if they came together.' : 'Name the pieces one set is made of (lehenga, blouse, dupatta…).'}</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {set.map(c => <button key={c} type="button" aria-pressed={picked.includes(c)} onClick={() => tap(c)} style={chip(!editing && picked.includes(c))}>{c}{editing ? ' ×' : ''}</button>)}
      </div>
      {(editing || !set.length) && (addable.length > 0
        ? <select aria-label="Add a piece to the set" value="" onChange={e => { if (e.target.value) addComponent(e.target.value); }} style={S.fInput}>
            <option value="">Add a piece…</option>
            {addable.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
        // the master sheet's names could not be read: typing is the only way left
        : <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', gap: 6 }}>
            <input aria-label="Add a component to the set" placeholder="Add a component" value={f.more} onChange={e => setF({ ...f, more: e.target.value })} onKeyDown={e => { if (e.key === 'Enter') addComponent(); }} style={{ ...S.fInput, minWidth: 0 }} />
            <button type="button" onClick={() => addComponent()} style={{ ...S.btnGhost, minHeight: 36 }}>Add</button>
          </div>)}
      {!editing && set.length > 0 && <>
        <QcGiver tailors={tailors} workers={workers} store={STORE} value={giver} onPick={n => { setF({ ...f, giver: n }); setTouched(true); setError(''); }} />
        {mine.length > 0 && <div style={{ fontSize: 11, color: T.tx2, lineHeight: 1.5 }}>
          {auto && <span style={{ display: 'block', color: T.tx3 }}>Filled in: only {auto} was given {picked.join(' + ')}.</span>}
          {mine.map(sh => <span key={sh.piece} style={{ display: 'block' }}>{picked.length > 1 ? `${sh.piece}: ` : `${sh.name}: `}{comeLine(sh)}</span>)}
        </div>}
        {sz.label && <div style={{ fontSize: 11, color: T.tx3 }}>{sz.label}</div>}
        <SizeQty sizes={sz.sizes} unit={unit} value={qty} onChange={setQty} onEnter={add} />
        <input type="date" aria-label="Date received" value={f.date} max={todayIST()} onChange={e => setF({ ...f, date: e.target.value })} style={S.fDate} />
        <input aria-label="Note" placeholder="Note — sizes, defects, bundle no." value={f.note} onKeyDown={e => { if (e.key === 'Enter') add(); }} onChange={e => setF({ ...f, note: e.target.value })} style={S.fInput} />
        {error && <div role="alert" style={{ background: 'rgba(239,68,68,.08)', border: '1px solid rgba(239,68,68,.2)', borderRadius: 6, padding: '8px 10px', fontSize: 11, color: T.re }}>{error}</div>}
        <button type="button" onClick={add} disabled={saving} style={{ ...S.btnPrimary, minHeight: 36, pointerEvents: saving ? 'none' : 'auto', opacity: saving ? 0.5 : 1 }}>{saving ? 'Saving…' : picked.length ? `+ Receive ${picked.join(' + ')}` : '+ Receive'}</button>
      </>}
      {!editing && rows !== null && <QcToCome shares={set.flatMap(c => sharesOf(steps, rows, c, sz.sizes))} />}
      {rows === null && <div style={{ fontSize: 11, color: T.tx3 }}>Loading the receipts…</div>}
      {rows?.length === 0 && set.length > 0 && <div style={{ fontSize: 11, color: T.tx3, lineHeight: 1.5 }}>Nothing received yet. Each hand-over you enter is counted per component, and Done becomes the number of whole sets.</div>}
      {!!rows?.length && <QcSummary stats={qcStats(set, rows, Number(step.qty_planned) || null, sz.sizes)} rows={rows} names={names} planned={Number(step.qty_planned) || 0} unit={unit} onRemove={remove} />}
      <ConfirmModal {...modalProps} />
    </div>
  );
}
