// "Work order" (canvas board "Admin: change the work order"): the running
// pipelines in the order the cutting master and the tailors get them. With
// nothing saved the order is by due date, then pipeline number; the arrows
// move a pipeline up or down and Save keeps it. A job a tailor has already
// started is still finished first.
import { useEffect, useState } from 'react';
import { T, S } from '../../../lib/theme';
import { friendlyError } from '../../../lib/friendlyError';
import Empty from '../../ui/Empty';
import { fmtDate } from '../flowStock';
import { byDue, listRunning, saveOrder, type OrderRow } from './setupData';
import type { Toast } from './FlowSetup';

const note = { fontSize: 12, color: T.tx2, lineHeight: 1.55 } as const;

export default function WorkOrder({ addToast }: { addToast: Toast }) {
  const [rows, setRows] = useState<OrderRow[] | null>(null);
  const [error, setError] = useState('');
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState<'' | 'save' | 'reset'>('');
  const load = () => { listRunning().then(r => { setRows(r); setError(''); setDirty(false); }).catch(e => { setRows(prev => prev ?? []); setError(friendlyError(e)); }); };
  useEffect(load, []);
  const ranked = !!rows?.some(r => r.work_rank != null);
  const move = (i: number, by: number) => setRows(prev => {
    if (!prev || !prev[i + by]) return prev;
    const next = prev.slice(); [next[i], next[i + by]] = [next[i + by], next[i]];
    setDirty(true);
    return next;
  });
  const save = async (ids: string[], what: 'save' | 'reset') => {
    if (busy) return;
    setBusy(what);
    try { await saveOrder(ids); addToast(what === 'save' ? 'Work order saved' : 'Back to due-date order', 'success'); load(); }
    catch (e) { addToast(friendlyError(e), 'error'); } finally { setBusy(''); }
  };
  // Nothing saved yet: "back" only undoes the moves on the screen. Otherwise it clears the saved order.
  const reset = () => {
    if (ranked) { void save([], 'reset'); return; }
    setRows(prev => (prev ? prev.slice().sort(byDue) : prev)); setDirty(false);
  };
  const arrow = (off: boolean) => ({ ...S.btnGhost, minWidth: 44, minHeight: 44, padding: 0, fontSize: 14, lineHeight: 1, opacity: off ? 0.3 : 1, pointerEvents: off ? 'none' : 'auto' } as const);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <span style={note}>{ranked ? 'This is the order you saved.' : 'Today the order is by due date, then pipeline number.'} Move a pipeline up to do it sooner. A job a tailor has already started is finished first.</span>
      {error && <div style={{ background: 'rgba(239,68,68,.08)', border: '1px solid rgba(239,68,68,.2)', borderRadius: 6, padding: '8px 10px', fontSize: 11, color: T.re }}>{error} <button type="button" onClick={load} style={{ ...S.btnGhost, ...S.btnSm, marginLeft: 8 }}>Retry</button></div>}
      {rows === null && <div style={{ padding: 30, textAlign: 'center', color: T.tx3, fontSize: 12 }}>Loading…</div>}
      {rows && rows.length === 0 && !error && <Empty icon="clipboard" title="No running pipelines" message="A pipeline shows here, and on the floor screens, once its status is Running." />}
      {rows && rows.length > 0 && <div style={{ border: `1px solid ${T.bd}`, borderRadius: 10, overflow: 'hidden', background: T.glass1 }}>
        {rows.map((r, i) => (
          <div key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 6px 6px 12px', borderTop: i ? `1px solid ${T.bd}` : undefined, minHeight: 56 }}>
            <span style={{ fontFamily: T.mono, fontSize: 12, color: T.tx3, width: 18, flexShrink: 0 }}>{i + 1}</span>
            <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
              <span style={{ fontSize: 14, fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}><span style={{ fontFamily: T.mono, fontSize: 11, color: T.tx3, marginRight: 6 }}>F-{r.flow_number}</span>{r.sku || r.title}</span>
              <span style={{ fontSize: 11, color: T.tx2 }}>{[r.pieces ? `${r.pieces} pcs` : '', r.due_date ? `due ${fmtDate(r.due_date)}` : 'no due date'].filter(Boolean).join(' · ')}</span>
            </span>
            <button type="button" onClick={() => move(i, -1)} aria-label={`Move F-${r.flow_number} up`} style={arrow(i === 0)}>▲</button>
            <button type="button" onClick={() => move(i, 1)} aria-label={`Move F-${r.flow_number} down`} style={arrow(i === rows.length - 1)}>▼</button>
          </div>
        ))}
      </div>}
      {rows && rows.length > 0 && <>
        <span style={note}>The cutting master and the tailors see the new order as soon as it is saved. A pipeline started later goes to the end until you move it.</span>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" onClick={reset}
            style={{ ...S.btnGhost, minHeight: 44, opacity: busy || (!ranked && !dirty) ? 0.5 : 1, pointerEvents: busy || (!ranked && !dirty) ? 'none' : 'auto' }}>{busy === 'reset' ? 'Saving…' : 'Back to due-date order'}</button>
          <button type="button" onClick={() => void save(rows.map(r => r.id), 'save')}
            style={{ ...S.btnPrimary, minHeight: 44, opacity: busy || !dirty ? 0.5 : 1, pointerEvents: busy || !dirty ? 'none' : 'auto' }}>{busy === 'save' ? 'Saving…' : 'Save order'}</button>
        </div>
      </>}
    </div>
  );
}
