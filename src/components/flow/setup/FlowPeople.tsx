// "Flow people" (canvas board "Admin: Flow people"): everyone who can sign in
// on the floor screens, and as what. Each person signs in with a phone number
// and a 4-digit PIN (owner, 8 Dec 2026), given here by admin or a manager. A
// tailor's name here is the name on his cards, so his screen and QC's list
// fill by themselves. Admins are not on this list — they stay in Settings →
// Users.
import { useEffect, useState } from 'react';
import { T, S, alpha } from '../../../lib/theme';
import { friendlyError } from '../../../lib/friendlyError';
import { useAuth } from '../../../hooks/useAuth';
import ConfirmModal, { useConfirm } from '../../ui/ConfirmModal';
import Empty from '../../ui/Empty';
import { FLOOR_KINDS, type FloorKind, type FloorLoginState, type FloorPerson } from '../../../types/flow';
import { KIND_LABEL } from '../floor/floorWords';
import { addPerson, listPeople, loginStates, removePerson } from './setupData';
import PersonLogin, { fourDigits, loginLine, tenDigits } from './PersonLogin';
import type { Toast } from './FlowSetup';

const COLOR: Record<FloorKind, string> = { tailor: T.ac2, cutting: T.yl, qc: T.gr, stock: T.gd };
const CAN: [string, string, string][] = [
  ['Tailor', 'Only his own work: the job to stitch now with its due date, note and files, the next jobs (locked) and his history.', 'Nothing to type. QC’s count fills his card. He can tell admin he is stuck.'],
  ['Cutting master', 'What to cut, in order, with its due date, note and files, and his history.', 'Enters what he cut, by piece and size. He can tell admin he is stuck.'],
  ['QC & finish', 'People who hold work, the job each is on, whole sets and what is short.', 'Receives the good pieces by piece and size, as on the QC step.'],
  ['Ready stock', 'What QC has passed and how much can still go to stock.', 'Adds lots to ready stock and shares the PDF, as on the Ready stock step.'],
];
const note = { fontSize: 12, color: T.tx2, lineHeight: 1.55 } as const;
const errBox = { background: 'rgba(239,68,68,.08)', border: '1px solid rgba(239,68,68,.2)', borderRadius: 6, padding: '8px 10px', fontSize: 11, color: T.re } as const;

export default function FlowPeople({ addToast }: { addToast: Toast }) {
  const { profile } = useAuth();
  const [rows, setRows] = useState<FloorPerson[] | null>(null);
  const [states, setStates] = useState<Record<string, FloorLoginState>>({});
  const [loadErr, setLoadErr] = useState('');
  const [name, setName] = useState('');
  const [kind, setKind] = useState<FloorKind>('tailor');
  const [phone, setPhone] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [help, setHelp] = useState(false);
  const [edit, setEdit] = useState<FloorPerson | null>(null);
  const { ask, modalProps } = useConfirm();
  // The people who may take a person off the list are the ones who may give a phone number and PIN.
  const canManage = ['admin', 'manager'].includes(profile?.role || '');

  const load = () => {
    Promise.all([listPeople(), loginStates()])
      .then(([r, s]) => { setRows(r); setStates(s); setLoadErr(''); })
      .catch(e => { setRows(prev => prev ?? []); setLoadErr(friendlyError(e)); });
  };
  useEffect(load, []);
  const add = async () => {
    const n = name.trim();
    if (saving) return;
    if (!n) { setError('Type the person’s name.'); return; }
    if (rows?.some(r => r.kind === kind && r.name.trim().toLowerCase() === n.toLowerCase())) { setError(`${n} is already on the list as ${KIND_LABEL[kind].en}.`); return; }
    if (phone && phone.length !== 10) { setError('Type the 10-digit phone number.'); return; }
    if (pin && pin.length !== 4) { setError('The PIN is 4 digits.'); return; }
    if (pin && !phone) { setError('Type the phone number this PIN is for.'); return; }
    if (phone && !pin && !states[phone]) { setError('Type a 4-digit PIN for this phone number.'); return; }
    setSaving(true); setError('');
    try {
      const p = await addPerson(n, kind, phone, pin);
      setName(''); setPhone(''); setPin('');
      addToast(`${p.name} added as ${KIND_LABEL[kind].en}${p.phone ? ', with a sign-in' : ''}`, 'success');
      load();
    } catch (e) { setError(friendlyError(e)); addToast(friendlyError(e), 'error'); } finally { setSaving(false); }
  };
  const remove = async (p: FloorPerson) => {
    if (!await ask({ title: `Remove ${p.name}?`, message: `${p.name} will no longer be able to sign in. Everything ${p.name} has entered stays, and the name stays on the cards.`, confirmLabel: 'Remove', danger: true })) return;
    try { await removePerson(p.id); addToast(`${p.name} removed`, 'success'); load(); }
    catch (e) { addToast(friendlyError(e), 'error'); }
  };
  const list = (rows ?? []).slice().sort((a, b) => FLOOR_KINDS.indexOf(a.kind) - FLOOR_KINDS.indexOf(b.kind) || a.name.localeCompare(b.name));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <span style={note}>Each person signs in on any phone: they open the app, tap <b>Floor login</b> and type their phone number and PIN. They see only Flow, and only their own part of it.</span>
      {loadErr && <div style={errBox}>{loadErr} <button type="button" onClick={load} style={{ ...S.btnGhost, ...S.btnSm, marginLeft: 8 }}>Retry</button></div>}
      {rows === null && <div style={{ padding: 30, textAlign: 'center', color: T.tx3, fontSize: 12 }}>Loading…</div>}
      {rows && rows.length === 0 && !loadErr && <Empty icon="phone" title="No Flow people yet" message="Add the tailors, the cutting master, QC and ready stock below, each with the phone number and PIN they sign in with." />}
      {list.length > 0 && <div style={{ border: `1px solid ${T.bd}`, borderRadius: 10, overflow: 'hidden', background: T.glass1 }}>
        {list.map((p, i) => {
          const line = loginLine(p, p.phone ? states[p.phone] : undefined);
          return (
            <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 6px 6px 12px', borderTop: i ? `1px solid ${T.bd}` : undefined, minHeight: 56 }}>
              <span aria-hidden="true" style={{ width: 32, height: 32, borderRadius: 16, background: alpha(COLOR[p.kind], 0.16), color: COLOR[p.kind], display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: T.sora, fontSize: 13, fontWeight: 700, flexShrink: 0 }}>{p.name.trim().charAt(0).toUpperCase()}</span>
              <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                <span style={{ display: 'flex', alignItems: 'baseline', gap: 8, minWidth: 0 }}>
                  <span style={{ fontSize: 14, fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11, color: COLOR[p.kind], whiteSpace: 'nowrap', flexShrink: 0 }}><span style={{ width: 8, height: 8, borderRadius: 4, background: COLOR[p.kind] }} />{KIND_LABEL[p.kind].en}</span>
                </span>
                <span style={{ fontSize: 11, color: line.color, fontFamily: p.phone ? T.mono : undefined, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{line.text}</span>
              </span>
              {canManage && <button type="button" onClick={() => setEdit(p)} style={{ ...S.btnGhost, minHeight: 44, flexShrink: 0 }}>{p.phone ? 'Sign-in' : 'Set sign-in'}</button>}
              {canManage && <button type="button" onClick={() => remove(p)} aria-label={`Remove ${p.name}`} style={{ ...S.btnGhost, minWidth: 44, minHeight: 44, padding: 0, fontSize: 18, lineHeight: 1, border: 'none', flexShrink: 0 }}>&#215;</button>}
            </div>
          );
        })}
      </div>}
      {list.length > 0 && <span style={note}>A tailor’s name here is the name on his cards, so his screen and QC’s list fill by themselves.</span>}
      <div style={{ border: `1px solid ${T.bd}`, borderRadius: 10, padding: 14, background: T.glass1, display: 'flex', flexDirection: 'column', gap: 10 }}>
        <label style={{ ...S.fLabel, marginBottom: 0 }} htmlFor="fp-name">Add a person</label>
        <input id="fp-name" value={name} maxLength={60} placeholder="Name (a tailor: as on his cards)" onChange={e => { setName(e.target.value); setError(''); }} onKeyDown={e => { if (e.key === 'Enter') void add(); }} style={S.fInput} />
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {FLOOR_KINDS.map(k => <button key={k} type="button" aria-pressed={kind === k} onClick={() => { setKind(k); setError(''); }}
            style={{ ...S.btnGhost, minHeight: 44, borderRadius: 999, ...(kind === k ? { border: `1px solid ${T.ac}`, color: T.ac2, background: T.ac3 } : {}) }}>{KIND_LABEL[k].en}</button>)}
        </div>
        {canManage ? <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.6fr) minmax(0, 1fr)', gap: 8 }}>
          <input value={phone} inputMode="numeric" autoComplete="off" maxLength={16} aria-label="Phone number" placeholder="Phone number" onChange={e => { setPhone(tenDigits(e.target.value)); setError(''); }} onKeyDown={e => { if (e.key === 'Enter') void add(); }} style={{ ...S.fInput, fontFamily: T.mono }} />
          <input value={pin} inputMode="numeric" autoComplete="off" maxLength={4} aria-label="PIN" placeholder="4-digit PIN" onChange={e => { setPin(fourDigits(e.target.value)); setError(''); }} onKeyDown={e => { if (e.key === 'Enter') void add(); }} style={{ ...S.fInput, fontFamily: T.mono }} />
        </div> : <span style={note}>An admin or manager gives the phone number and PIN.</span>}
        <button type="button" onClick={() => setHelp(!help)} aria-expanded={help} style={{ alignSelf: 'flex-start', background: 'none', border: 0, padding: '6px 0', minHeight: 32, color: T.ac2, fontSize: 12, fontFamily: 'inherit', cursor: 'pointer', textDecoration: 'underline' }}>What each kind of person can do</button>
        {help && <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {CAN.map(([who, sees, does]) => <div key={who} style={note}><b style={{ color: T.tx }}>{who}.</b> Sees: {sees} Does: {does}</div>)}
          <div style={note}><b style={{ color: T.tx }}>No deleting from the floor.</b> None of them can change or remove a saved entry. They tell admin, who corrects it on the pipeline screen.</div>
          <div style={note}><b style={{ color: T.tx }}>Wrong PINs.</b> From the third wrong try the number has to wait, a little longer each time. After ten in a row it is blocked until a new PIN is set here.</div>
        </div>}
        {error && <div role="alert" style={errBox}>{error}</div>}
        <button type="button" onClick={() => void add()} style={{ ...S.btnPrimary, minHeight: 44, pointerEvents: saving ? 'none' : 'auto', opacity: saving ? 0.5 : 1 }}>{saving ? 'Adding…' : 'Add person'}</button>
      </div>
      {edit && <PersonLogin person={edit} states={states} sharedWith={list.filter(x => x.id !== edit.id && !!edit.phone && x.phone === edit.phone).map(x => `${x.name} (${KIND_LABEL[x.kind].en})`)}
        onClose={() => setEdit(null)} onSaved={() => { setEdit(null); load(); }} addToast={addToast} />}
      <ConfirmModal {...modalProps} />
    </div>
  );
}
