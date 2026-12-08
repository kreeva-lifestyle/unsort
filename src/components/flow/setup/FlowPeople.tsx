// "Flow people" (canvas board "Admin: Flow people"): everyone who can sign in
// on the floor phone, and as what. A tailor's name here is the name on his
// cards, so his screen and QC's list fill by themselves. Admins are not on
// this list — they stay in Settings → Users.
import { useEffect, useState } from 'react';
import { T, S, alpha } from '../../../lib/theme';
import { friendlyError } from '../../../lib/friendlyError';
import { useAuth } from '../../../hooks/useAuth';
import ConfirmModal, { useConfirm } from '../../ui/ConfirmModal';
import Empty from '../../ui/Empty';
import { FLOOR_KINDS, type FloorKind, type FloorPerson } from '../../../types/flow';
import { KIND_LABEL } from '../floor/floorWords';
import { addPerson, listPeople, removePerson } from './setupData';
import type { Toast } from './FlowSetup';

const COLOR: Record<FloorKind, string> = { tailor: T.ac2, cutting: T.yl, qc: T.gr, stock: T.gd };
const CAN: [string, string, string][] = [
  ['Tailor', 'Only his own work: the job to stitch now with its due date, note and files, the next jobs (locked) and his history.', 'Nothing to type. QC’s count fills his card. He can tell admin he is stuck.'],
  ['Cutting master', 'What to cut, in order, with its due date, note and files, and his history.', 'Enters what he cut, by piece and size. He can tell admin he is stuck.'],
  ['QC & finish', 'People who hold work, the job each is on, whole sets and what is short.', 'Receives the good pieces by piece and size, as on the QC step.'],
  ['Ready stock', 'What QC has passed and how much can still go to stock.', 'Adds lots to ready stock and shares the PDF, as on the Ready stock step.'],
];
const note = { fontSize: 12, color: T.tx2, lineHeight: 1.55 } as const;

export default function FlowPeople({ addToast }: { addToast: Toast }) {
  const { profile } = useAuth();
  const [rows, setRows] = useState<FloorPerson[] | null>(null);
  const [loadErr, setLoadErr] = useState('');
  const [name, setName] = useState('');
  const [kind, setKind] = useState<FloorKind>('tailor');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [help, setHelp] = useState(false);
  const { ask, modalProps } = useConfirm();
  const canRemove = ['admin', 'manager'].includes(profile?.role || '');

  const load = () => { listPeople().then(r => { setRows(r); setLoadErr(''); }).catch(e => { setRows(prev => prev ?? []); setLoadErr(friendlyError(e)); }); };
  useEffect(load, []);
  const add = async () => {
    const n = name.trim();
    if (saving) return;
    if (!n) { setError('Type the person’s name.'); return; }
    if (rows?.some(r => r.kind === kind && r.name.trim().toLowerCase() === n.toLowerCase())) { setError(`${n} is already on the list as ${KIND_LABEL[kind].en}.`); return; }
    setSaving(true); setError('');
    try { const p = await addPerson(n, kind); setRows(prev => [...(prev ?? []), p]); setName(''); addToast(`${p.name} added as ${KIND_LABEL[kind].en}`, 'success'); }
    catch (e) { setError(friendlyError(e)); addToast(friendlyError(e), 'error'); } finally { setSaving(false); }
  };
  const remove = async (p: FloorPerson) => {
    if (!await ask({ title: `Remove ${p.name}?`, message: `${p.name} will no longer be on the floor phone’s list. Everything ${p.name} has entered stays, and the name stays on the cards.`, confirmLabel: 'Remove', danger: true })) return;
    try { await removePerson(p.id); setRows(prev => (prev ?? []).filter(x => x.id !== p.id)); addToast(`${p.name} removed`, 'success'); }
    catch (e) { addToast(friendlyError(e), 'error'); }
  };
  const list = (rows ?? []).slice().sort((a, b) => FLOOR_KINDS.indexOf(a.kind) - FLOOR_KINDS.indexOf(b.kind) || a.name.localeCompare(b.name));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <span style={note}>The phone on the floor signs in once with a <b>Flow floor</b> login (Settings → Users → Invite User → role “Flow floor”). After that each person taps their own name. They see only Flow, and only their own part of it.</span>
      {loadErr && <div style={{ background: 'rgba(239,68,68,.08)', border: '1px solid rgba(239,68,68,.2)', borderRadius: 6, padding: '8px 10px', fontSize: 11, color: T.re }}>{loadErr} <button type="button" onClick={load} style={{ ...S.btnGhost, ...S.btnSm, marginLeft: 8 }}>Retry</button></div>}
      {rows === null && <div style={{ padding: 30, textAlign: 'center', color: T.tx3, fontSize: 12 }}>Loading…</div>}
      {rows && rows.length === 0 && !loadErr && <Empty icon="phone" title="No Flow people yet" message="Add the tailors, the cutting master, QC and ready stock below. Each one then has a name to tap on the floor phone." />}
      {list.length > 0 && <div style={{ border: `1px solid ${T.bd}`, borderRadius: 10, overflow: 'hidden', background: T.glass1 }}>
        {list.map((p, i) => (
          <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 6px 6px 12px', borderTop: i ? `1px solid ${T.bd}` : undefined, minHeight: 52 }}>
            <span aria-hidden="true" style={{ width: 32, height: 32, borderRadius: 16, background: alpha(COLOR[p.kind], 0.16), color: COLOR[p.kind], display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: T.sora, fontSize: 13, fontWeight: 700, flexShrink: 0 }}>{p.name.trim().charAt(0).toUpperCase()}</span>
            <span style={{ flex: 1, minWidth: 0, fontSize: 14, fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11, color: COLOR[p.kind], whiteSpace: 'nowrap' }}><span style={{ width: 8, height: 8, borderRadius: 4, background: COLOR[p.kind] }} />{KIND_LABEL[p.kind].en}</span>
            {canRemove && <button type="button" onClick={() => remove(p)} aria-label={`Remove ${p.name}`} style={{ ...S.btnGhost, minWidth: 44, minHeight: 44, padding: 0, fontSize: 18, lineHeight: 1, border: 'none' }}>&#215;</button>}
          </div>
        ))}
      </div>}
      {list.length > 0 && <span style={note}>A tailor’s name here is the name on his cards, so his screen and QC’s list fill by themselves.</span>}
      <div style={{ border: `1px solid ${T.bd}`, borderRadius: 10, padding: 14, background: T.glass1, display: 'flex', flexDirection: 'column', gap: 10 }}>
        <label style={{ ...S.fLabel, marginBottom: 0 }} htmlFor="fp-name">Add a person</label>
        <input id="fp-name" value={name} maxLength={60} placeholder="Name — for a tailor, exactly as on his cards" onChange={e => { setName(e.target.value); setError(''); }} onKeyDown={e => { if (e.key === 'Enter') void add(); }} style={S.fInput} />
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {FLOOR_KINDS.map(k => <button key={k} type="button" aria-pressed={kind === k} onClick={() => { setKind(k); setError(''); }}
            style={{ ...S.btnGhost, minHeight: 44, borderRadius: 999, ...(kind === k ? { border: `1px solid ${T.ac}`, color: T.ac2, background: T.ac3 } : {}) }}>{KIND_LABEL[k].en}</button>)}
        </div>
        <button type="button" onClick={() => setHelp(!help)} aria-expanded={help} style={{ alignSelf: 'flex-start', background: 'none', border: 0, padding: '6px 0', minHeight: 32, color: T.ac2, fontSize: 12, fontFamily: 'inherit', cursor: 'pointer', textDecoration: 'underline' }}>What each kind of person can do</button>
        {help && <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {CAN.map(([who, sees, does]) => <div key={who} style={note}><b style={{ color: T.tx }}>{who}.</b> Sees: {sees} Does: {does}</div>)}
          <div style={note}><b style={{ color: T.tx }}>No deleting from the floor.</b> None of them can change or remove a saved entry. They tell admin, who corrects it on the pipeline screen.</div>
        </div>}
        {error && <div style={{ background: 'rgba(239,68,68,.08)', border: '1px solid rgba(239,68,68,.2)', borderRadius: 6, padding: '8px 10px', fontSize: 11, color: T.re }}>{error}</div>}
        <button type="button" onClick={() => void add()} style={{ ...S.btnPrimary, minHeight: 44, pointerEvents: saving ? 'none' : 'auto', opacity: saving ? 0.5 : 1 }}>{saving ? 'Adding…' : 'Add person'}</button>
      </div>
      <ConfirmModal {...modalProps} />
    </div>
  );
}
