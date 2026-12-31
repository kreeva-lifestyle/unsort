// Record one movement on a job. SEND OUT (owner, 21 Dec 2026, "Lock the
// material"): everything the job lists and has not gone yet goes in one go, as
// listed (a row per TP, the total under them) — nothing is typed — with any
// rejected pieces going back for rework; with no material left to give it only
// sends rejected pieces back for rework; the first send-out of a job with no
// materials is the hand-over itself. RECEIVE: pieces OK / rejected and leftover material returned — one
// box for a material, spread over its rows, and the jobworker's challan /
// invoice number (owner, 16 Dec 2026). On an embroidery job a receipt also
// takes what came back of each sub-component, beside what was given to make
// (owner, 18 Dec 2026), and no material: it is not received back and is not
// shown (owner, 31 Dec 2026). Every receipt says how many pieces were given;
// one that takes material says how much of each was given. The server
// re-checks every limit under a lock.
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { T, S } from '../../lib/theme';
import { friendlyError } from '../../lib/friendlyError';
import { numericKeyDown } from '../../lib/numericInput';
import { useModalLock } from '../../hooks/useModalLock';
import { useBackClose } from '../../hooks/useBackClose';
import DateInput from '../ui/DateInput';
import { addEntry } from './jobworkApi';
import JwChallanSeen from './JwChallanSeen';
import ReceiveSubs from './ReceiveSubs';
import SendOutList from './SendOutList';
import { subsBack, subsToMake, subKey, subUnitWord } from './jobworkSubsBack';
import { today, qty, qu, unitShort, validQty, materialBalances, groupBalances, rowsWord, rejectedHeld, totalByUnit, isEmbroidery, n, type JobDetail, type MaterialGroup } from './jobworkModel';

const r3 = (v: number) => Math.round(v * 1000) / 1000;

export default function EntryModal({ kind, detail, onClose, onSaved, addToast }: {
  kind: 'out' | 'in';
  detail: JobDetail;
  onClose: () => void;
  onSaved: () => void;
  addToast: (m: string, t?: string) => void;
}) {
  useModalLock();
  useBackClose(true, onClose);
  const { job } = detail;
  const bal = materialBalances(detail, job.pcs_ok, job.pieces).filter(b => !b.m.removed);
  // Send out lists every row: a TP goes or stays. What comes back is typed once for a material and spread over its rows;
  // an embroidery job's receipt takes no material.
  const noMaterial = kind === 'in' && isEmbroidery(job.job_type);
  const rows: MaterialGroup[] = kind === 'out' ? bal.map(b => ({ ...groupBalances([b])[0], key: b.m.id })) : noMaterial ? [] : groupBalances(bal);
  const out = (r: MaterialGroup) => r.sent - r.returned;
  // What a row still needs (send out): the quantity the job lists for it − already sent (a costing row: pieces × usage − sent).
  const need = (r: MaterialGroup) => { const m = r.items[0].m; return m.qty != null ? Math.max(0, r3(n(m.qty) - r.sent)) : m.per_piece == null ? null : Math.max(0, n(m.per_piece) * job.pieces - r.sent); };
  const held = rejectedHeld(job);
  const [date, setDate] = useState(today());
  const [ok, setOk] = useState('');
  const [rej, setRej] = useState('');
  const [rework, setRework] = useState('');
  const [note, setNote] = useState('');
  const [challan, setChallan] = useState('');
  // Embroidery: what comes back of each sub-component now, by name.
  const subRows = kind === 'in' ? subsToMake(detail.subcomponents ?? []) : [], back = subsBack(detail.entries);
  const [sq, setSq] = useState<Record<string, string>>({});
  // Receive: what comes back of a material, typed once for it.
  const [q, setQ] = useState<Record<string, string>>({});
  // Send out: every row with something still to go, at what is left of it.
  const toGo = kind === 'out' ? rows.map(r => ({ r, nd: r3(need(r) ?? 0) })).filter(x => x.nd > 0) : [];
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const int = (s: string) => (s.trim() === '' ? 0 : Number(s));
  // First send-out: saving it with nothing filled records the hand-over date.
  const firstOut = kind === 'out' && job.out_count === 0;
  const u = job.qty_unit, word = u === 'm' ? 'Meters' : 'Pieces';
  const handOverOnly = firstOut && toGo.length === 0 && held === 0;
  const reworkOnly = kind === 'out' && !firstOut && toGo.length === 0;
  const typed = (r: MaterialGroup) => Number(q[r.key] || 0);
  // A return is taken off the material's rows in turn, each up to what it still has out.
  const spread = (r: MaterialGroup, total: number) => { let left = total; return r.items.map(b => { const cap = Math.max(0, b.sent - b.returned), take = kind === 'out' ? left : Math.min(left, cap); left -= take; return { material_id: b.m.id, qty: kind === 'out' ? take : Math.min(cap, r3(take)) }; }); };
  const submit = async () => {
    if (saving) return;
    const nums = [ok, rej, rework].map(int);
    if ([ok, rej, rework].some(s => s.trim() !== '' && !validQty(s, u)))
      return setError(u === 'm' ? 'Meters take up to 2 decimals (e.g. 3.25)' : 'Pieces must be whole numbers');
    if (kind === 'in' && nums[0] + nums[1] > job.pcs_remaining + 1e-9) return setError(`Only ${qu(job.pcs_remaining, u)} still with the jobworker`);
    if (kind === 'out' && nums[2] > held + 1e-9) return setError(`Only ${qu(held, u)} rejected can go back for rework`);
    if (rows.some(r => !Number.isFinite(typed(r)) || typed(r) < 0)) return setError('Quantities cannot be negative');
    const over = kind === 'in' ? rows.find(r => typed(r) > out(r) + 1e-9) : undefined;
    if (over) return setError(`Only ${qty(out(over))} ${unitShort(over.unit)} ${over.name} was sent and not yet returned`);
    const subs: { name: string; qty: number }[] = [];
    for (const r of subRows) {
      const v = (sq[subKey(r.name)] ?? '').trim(), x = Number(v), left = r3(r.qty - (back[subKey(r.name)] ?? 0)), w = subUnitWord(r.unit);
      if (!v) continue;
      if (!Number.isFinite(x) || x < 0) return setError('Quantities cannot be negative');
      if (r.unit !== 'Meter' && !Number.isInteger(x)) return setError(`${r.name} is counted in whole ${w === 'heads' ? 'heads' : 'pieces'}`);
      if (Math.round(x * 100) / 100 !== x) return setError(`${r.name}: at most 2 decimals`);
      if (x > left + 1e-9) return setError(left > 0 ? `Only ${qty(left)} ${w} of ${r.name} still to come` : `All ${qty(r.qty)} ${w} of ${r.name} already came back`);
      if (x > 0) subs.push({ name: r.name, qty: x });
    }
    const lines = kind === 'out' ? toGo.map(x => ({ material_id: x.r.key, qty: x.nd })) : rows.flatMap(r => spread(r, typed(r)));
    const empty = lines.every(l => !l.qty) && nums.every(x => !x) && !subs.length;
    const what = noMaterial ? `${word.toLowerCase()}${subRows.length ? ' or sub-components' : ''}` : `${word.toLowerCase()}${subRows.length ? ', sub-components' : ''} or material`;
    if (empty && !firstOut) return setError(kind === 'in' ? `Enter the ${what} that came back` : `Enter the rejected ${word.toLowerCase()} going back for rework`);
    setSaving(true);
    const { error: err } = await addEntry(job.id, kind, { date, ok: nums[0], rejected: nums[1], rework: nums[2], note, lines, challan: kind === 'in' ? challan : '', subs });
    setSaving(false);
    if (err) { setError(friendlyError(err)); return; }
    addToast(kind === 'in' ? `Received on JW #${job.jw_number}` : empty ? `JW #${job.jw_number} handed over to ${job.vendor_name}` : reworkOnly ? `${qu(nums[2], u)} sent back for rework on JW #${job.jw_number}` : `Sent out on JW #${job.jw_number}`, 'success');
    onSaved();
  };

  const numInput = (value: string, set: (v: string) => void, label: string, ph = '0') => (
    <input value={value} onChange={e => { set(e.target.value); setError(''); }} onKeyDown={e => { numericKeyDown(e); if (e.key === 'Enter') { e.preventDefault(); submit(); } }}
      type="number" min="0" inputMode="decimal" placeholder={ph} aria-label={label} style={{ ...S.fInput, width: '100%', height: 44, fontSize: 15 }} />
  );
  return createPortal(
    <div style={S.modalOverlay}>
      <div className="modal-inner" style={{ ...S.modalBox, width: 460 }} onClick={e => e.stopPropagation()}>
        <div style={S.modalHead}>
          <div style={{ minWidth: 0 }}>
            <div style={S.modalTitle}>{kind === 'in' ? 'Receive' : reworkOnly ? 'Send for rework' : 'Send out'}</div>
            <div style={{ fontSize: 10, color: T.tx3, marginTop: 2 }}>JW #{job.jw_number} · {job.sku} · {job.vendor_name}</div>
          </div>
          <button type="button" onClick={onClose} style={S.modalClose} aria-label="Close">&#215;</button>
        </div>
        <div style={{ padding: '14px 18px 18px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 12 }}>
          {kind === 'out' && (
            <div style={{ fontSize: 11, color: T.tx2, lineHeight: 1.55, background: T.glass1, border: `1px solid ${T.bd}`, borderRadius: T.rSm, padding: '8px 10px' }}>
              {handOverOnly
                ? <>Records the day the work went to <b style={{ color: T.tx }}>{job.vendor_name}</b> — the job then shows <b style={{ color: T.tx }}>With jobworker</b>. To also track fabric, lining or thread given, add materials under ⋯ More → Edit job.</>
                : reworkOnly
                  ? <>Rejected {word.toLowerCase()} going back to <b style={{ color: T.tx }}>{job.vendor_name}</b> for rework. The material went with the job and is not sent again.</>
                  : <>Everything the job lists goes to <b style={{ color: T.tx }}>{job.vendor_name}</b> now, as listed — the quantities can't be changed here.{firstOut ? ' To change them, close this and use ⋯ More → Edit job first.' : ''} After this the job's material can't be changed.</>}
            </div>
          )}
          <div className={kind === 'in' ? 'two-col' : undefined} style={kind === 'in' ? { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 } : undefined}>
            <div><label style={S.fLabel}>Date</label><DateInput value={date} max={today()} onChange={e => setDate(e.target.value)} style={{ width: '100%', height: 44 }} /></div>
            {kind === 'in' && <div><label style={S.fLabel}>Challan / invoice no.</label><input value={challan} onChange={e => setChallan(e.target.value)} maxLength={40} placeholder="e.g. 1452" aria-label="Challan or invoice number"
              style={{ ...S.fInput, width: '100%', height: 44, fontFamily: T.mono }} /></div>}
          </div>
          {kind === 'in' && <JwChallanSeen vendor={job.vendor_name} no={challan} />}
          {kind === 'in' && (<>
            <div style={{ fontSize: 11, color: T.tx2 }}>Given to make <b style={{ color: T.tx }}>{qu(job.pieces, u)}</b> · <b style={{ color: T.tx }}>{qu(job.pcs_remaining, u)}</b> still with the jobworker</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div><label style={S.fLabel}>{word} OK</label>{numInput(ok, setOk, `${word} OK`)}</div>
              <div><label style={S.fLabel}>{word} rejected</label>{numInput(rej, setRej, `${word} rejected`)}</div>
            </div>
            <ReceiveSubs rows={subRows} back={back} value={sq} onChange={v => { setSq(v); setError(''); }} onEnter={submit} />
          </>)}
          {kind === 'out' && held > 0 && (
            <div><label style={S.fLabel}>Rejected {word.toLowerCase()} sent back for rework <span style={{ color: T.tx3, textTransform: 'none', letterSpacing: 0 }}>({qu(held, u)} with us)</span></label>{numInput(rework, setRework, `Rework ${word.toLowerCase()}`)}</div>
          )}
          {kind === 'out' && toGo.length > 0 && <SendOutList rows={toGo.map(x => ({ key: x.r.key, name: x.r.name, unit: x.r.unit, qty: x.nd, tp: x.r.items[0].m.po_tp_no }))} />}
          {kind === 'in' && rows.length > 0 && (
            <div>
              <label style={S.fLabel}>Material returned (leftover)</label>
              {rows.map(r => {
                const u = unitShort(r.unit), costed = r.items.every(b => b.m.per_piece != null);
                // Receive: the tap fills the expected leftover (sent − returned −
                // used by OK pieces) when a usage/pc is known, else what is unreturned.
                const back = r3(costed ? Math.max(0, r.held) : out(r));
                const hint = costed ? `leftover expected ${qty(back)} ${u}` : `${qty(back)} ${u} not returned`;
                return (
                  <div key={r.key} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 120px', gap: 10, alignItems: 'center', marginBottom: 8 }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 600, color: T.tx, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.name} <span style={{ fontWeight: 400, color: T.tx3, fontSize: 11 }}>{`${qty(r.sent)} ${u} given`}{r.rows > 1 ? ` · ${rowsWord(r.rows, r.unit)}` : ''}</span></div>
                      <button type="button" className="touch44" disabled={back <= 0}
                        onClick={() => setQ(x => ({ ...x, [r.key]: String(back) }))}
                        style={{ background: 'none', border: 'none', padding: '4px 0', fontSize: 10, color: T.ac2, cursor: 'pointer', fontFamily: T.sans }}>{hint}</button>
                    </div>
                    {numInput(q[r.key] ?? '', v => setQ(x => ({ ...x, [r.key]: v })), `${r.name} quantity`)}
                  </div>
                );
              })}
              {rows.length > 1 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', borderTop: `1px solid ${T.bd}`, paddingTop: 8, fontSize: 12, color: T.tx3 }}>
                  <span>Total returned</span>
                  <b style={{ fontFamily: T.mono, fontSize: 14, color: T.tx }}>{totalByUnit(rows.map(r => ({ unit: r.unit, qty: typed(r) }))) || '0'}</b>
                </div>
              )}
            </div>
          )}
          <div><label style={S.fLabel}>Note</label><input value={note} onChange={e => setNote(e.target.value)} placeholder={kind === 'in' ? 'e.g. 2 pcs thread pulls' : 'e.g. challan no., sent by'} style={{ ...S.fInput, width: '100%', height: 44 }} /></div>
          {error && <div role="alert" style={S.errorBox}>{error}</div>}
          <div style={{ display: 'flex', gap: 10 }}>
            <button type="button" onClick={onClose} style={{ ...S.btnGhost, minHeight: 44 }}>Cancel</button>
            <button type="button" onClick={submit} style={{ ...S.btnPrimary, flex: 1, minHeight: 44, pointerEvents: saving ? 'none' : 'auto', opacity: saving ? 0.5 : 1 }}>
              {saving ? 'Saving…' : kind === 'in' ? 'Save receipt' : handOverOnly ? 'Mark handed over' : reworkOnly ? 'Send for rework' : 'Send out all'}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
