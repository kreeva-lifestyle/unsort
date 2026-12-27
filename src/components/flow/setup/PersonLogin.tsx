// "Sign-in" for one Flow person (owner, 8 Dec 2026: "Flow users will be able
// to login via phone number and PIN"): the number they sign in with and a
// 4-digit PIN, set by admin or a manager. The PIN is never shown again — a
// forgotten one is replaced here, and a new PIN signs that number out on
// every phone. The PIN belongs to the number: two names with one number (a
// man who cuts and also does QC) share it. A form: it stays open on a tap
// outside; ×, Cancel and Back close it.
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { T, S } from '../../../lib/theme';
import { friendlyError } from '../../../lib/friendlyError';
import { useBackClose } from '../../../hooks/useBackClose';
import { useModalLock } from '../../../hooks/useModalLock';
import type { FloorLoginState, FloorPerson } from '../../../types/flow';
import { setLogin } from './setupData';
import type { Toast } from './FlowSetup';

/** What was typed, as a 10-digit number ("+91 98765 43210" and "098765 43210" lose their prefix). */
export const tenDigits = (v: string) => { const d = v.replace(/\D/g, ''); return /^(91\d{10}|0\d{10})$/.test(d) ? d.slice(-10) : d.slice(0, 10); };
export const fourDigits = (v: string) => v.replace(/\D/g, '').slice(0, 4);
export const showPhone = (p: string) => `${p.slice(0, 5)} ${p.slice(5)}`;
/** One short line on a person's sign-in, how loud it is, and (in the form) what to do about it. */
export function loginLine(p: FloorPerson, st: FloorLoginState | undefined): { text: string; color: string; more?: string } {
  if (!p.phone) return { text: 'No sign-in yet', color: T.tx3 };
  if (!st) return { text: `${showPhone(p.phone)} · no PIN yet`, color: T.yl, more: 'Type a PIN so this number can sign in.' };
  if (st.blocked) return { text: `${showPhone(p.phone)} · blocked`, color: T.re, more: 'Blocked after 10 wrong PINs in a row. A new PIN opens it again.' };
  return { text: `${showPhone(p.phone)} · PIN set`, color: T.tx2 };
}

const note = { fontSize: 11, color: T.tx3, lineHeight: 1.5 } as const;

export default function PersonLogin({ person, states, sharedWith, onClose, onSaved, addToast }: {
  person: FloorPerson;
  /** Every sign-in's state, by phone number. */
  states: Record<string, FloorLoginState>;
  /** Other names that carry this person's number. */
  sharedWith: string[];
  onClose: () => void;
  onSaved: () => void;
  addToast: Toast;
}) {
  const [phone, setPhone] = useState(person.phone ?? '');
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  useModalLock();
  useBackClose(true, onClose);
  const now = loginLine(person, person.phone ? states[person.phone] : undefined);
  const same = phone === (person.phone ?? '');

  const save = async () => {
    if (saving) return;
    if (phone && phone.length !== 10) { setError('Type the 10-digit phone number.'); return; }
    if (pin && pin.length !== 4) { setError('The PIN is 4 digits.'); return; }
    if (pin && !phone) { setError('Type the phone number this PIN is for.'); return; }
    if (phone && !pin && !states[phone]) { setError('Type a 4-digit PIN for this phone number.'); return; }
    if (same && !pin) { onClose(); return; }   // nothing was changed
    setSaving(true); setError('');
    try {
      await setLogin(person.id, phone, pin);
      addToast(!phone ? `${person.name} can no longer sign in` : pin ? `${person.name}: new PIN saved` : `${person.name}: phone number saved`, 'success');
      onSaved();
    } catch (e) { setError(friendlyError(e)); setSaving(false); }
  };

  return createPortal(
    <div style={S.modalOverlay} onClick={e => e.stopPropagation()}>
      <form className="modal-inner" style={S.modalBox} onClick={e => e.stopPropagation()} onSubmit={e => { e.preventDefault(); void save(); }}>
        <div style={S.modalHead}>
          <span style={S.modalTitle}>Sign-in · {person.name}</span>
          <button type="button" onClick={onClose} style={S.modalClose} aria-label="Close">&#215;</button>
        </div>
        <div style={{ padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <span style={{ fontSize: 12, color: now.color }}>{now.text}{now.more ? ` — ${now.more}` : ''}</span>
          <div>
            <label style={S.fLabel} htmlFor="pl-phone">Phone number</label>
            <input id="pl-phone" value={phone} inputMode="numeric" autoComplete="off" maxLength={16} placeholder="10 digits" autoFocus={!person.phone}
              onChange={e => { setPhone(tenDigits(e.target.value)); setError(''); }} style={{ ...S.fInput, fontFamily: T.mono }} />
          </div>
          <div>
            <label style={S.fLabel} htmlFor="pl-pin">{person.phone && states[person.phone] ? 'New PIN' : 'PIN'}</label>
            <input id="pl-pin" value={pin} inputMode="numeric" autoComplete="off" maxLength={4} placeholder={phone && states[phone] ? 'Leave empty to keep the current PIN' : '4 digits'}
              onChange={e => { setPin(fourDigits(e.target.value)); setError(''); }} style={{ ...S.fInput, fontFamily: T.mono }} />
          </div>
          <span style={note}>They open the app, tap “Floor login” and type this number and PIN. A new PIN signs this number out on every phone. Empty the phone number to take the sign-in away.</span>
          {sharedWith.length > 0 && <span style={note}>This number also signs in as {sharedWith.join(', ')}. The PIN belongs to the number, so it is the same for them.</span>}
          {error && <div role="alert" style={{ background: 'rgba(239,68,68,.08)', border: '1px solid rgba(239,68,68,.2)', borderRadius: 6, padding: '8px 10px', fontSize: 11, color: T.re }}>{error}</div>}
        </div>
        <div style={{ padding: '12px 18px', borderTop: `1px solid ${T.bd}`, display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button type="button" onClick={onClose} style={{ ...S.btnGhost, minHeight: 44 }}>Cancel</button>
          <button type="submit" style={{ ...S.btnPrimary, minHeight: 44, pointerEvents: saving ? 'none' : 'auto', opacity: saving ? 0.5 : 1 }}>{saving ? 'Saving…' : 'Save'}</button>
        </div>
      </form>
    </div>,
    document.body,
  );
}
