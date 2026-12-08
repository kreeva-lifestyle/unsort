// The Flow floor sign-in on the sign-in page (owner, 8 Dec 2026: "Flow users
// will be able to login via phone number and PIN"). A tailor, the cutting
// master, QC or ready stock types their phone number and 4-digit PIN; the
// database checks them (flow_floor_login) and hands back a pass, and the app
// opens on that person's floor screens. The phone never becomes a signed-in
// account: the pass opens the floor screens and nothing else. The phone
// remembers the numbers that signed in on it (the name and the number, never
// the PIN), so the next time it is one tap and the PIN. Hindi first: most of
// the people here read Hindi.
import { useEffect, useRef, useState } from 'react';
import { T, S } from '../../lib/theme';
import { supabase, SUPABASE_ANON_KEY } from '../../lib/supabase';
import { clearFloorEnded, floorEnded, markFloorDevice, setFloorSession } from '../flow/floor/floorDevice';

type Kept = { phone: string; name: string };
type Answer = { ok?: boolean; reason?: string; seconds?: number; token?: string; people?: { name?: string }[] };
const KEY = 'do.floor.numbers';
const MAX = 6;
const read = (): Kept[] => {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(v) ? v.filter((x): x is Kept => !!x && /^\d{10}$/.test(x.phone) && typeof x.name === 'string').slice(0, MAX) : [];
  } catch { return []; }
};
const write = (list: Kept[]) => { try { localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX))); } catch { /* private mode: just not remembered */ } };
/** What was typed, as a 10-digit number ("+91 98765 43210" and "098765 43210" lose their prefix). */
const ten = (v: string) => { const d = v.replace(/\D/g, ''); return /^(91\d{10}|0\d{10})$/.test(d) ? d.slice(-10) : d.slice(0, 10); };

const W = {
  phone: 'मोबाइल नंबर के 10 अंक लिखें। · Type the 10-digit phone number.',
  pin: 'पिन के 4 अंक लिखें। · Type the 4-digit PIN.',
  wrong: 'नंबर या पिन गलत है। · Wrong number or PIN.',
  blocked: 'बहुत बार गलत पिन डाला गया। एडमिन से नया पिन लें। · Too many wrong PINs. Ask admin for a new PIN.',
  offline: 'नहीं खुल पाया। इंटरनेट देखें और फिर कोशिश करें। · Could not sign in. Check the internet and try again.',
  ended: 'यह फ़ोन लॉग आउट हो गया था। नंबर और पिन फिर डालें। · This phone was signed out. Type the number and PIN again.',
};
const label: React.CSSProperties = { display: 'block', fontSize: 12, color: T.tx2, fontWeight: 500, marginBottom: 6 };
const inp: React.CSSProperties = { ...S.fInput, height: 48, fontSize: 18, padding: '12px 16px', borderRadius: 10, fontFamily: T.mono, letterSpacing: '0.06em' };
const link: React.CSSProperties = { background: 'transparent', border: 'none', color: T.tx2, fontSize: 12, cursor: 'pointer', minHeight: 44, padding: '12px 10px', fontFamily: T.sans };

export default function FloorLogin({ onStaff }: {
  /** Back to the email and password form (staff). */
  onStaff: () => void;
}) {
  const [numbers] = useState<Kept[]>(read);
  /** The pass this phone held stopped working (a new PIN, or five newer sign-ins on the number): said once. */
  const [ended] = useState(floorEnded);
  const [phone, setPhone] = useState(() => (numbers.length === 1 ? numbers[0].phone : ''));
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  /** Seconds this number still has to wait after wrong PINs. */
  const [wait, setWait] = useState(0);
  // A ref, not the `busy` state: two quick taps land before the screen has drawn the disabled button.
  const sending = useRef(false);
  const alive = useRef(true);
  const pinRef = useRef<HTMLInputElement>(null);
  useEffect(() => { alive.current = true; clearFloorEnded(); return () => { alive.current = false; }; }, []);
  useEffect(() => {
    if (wait <= 0) return;
    const t = window.setTimeout(() => setWait(w => w - 1), 1000);
    return () => window.clearTimeout(t);
  }, [wait]);

  const pick = (k: Kept | null) => { setError(''); setPin(''); setWait(0); setPhone(k ? k.phone : ''); if (k) pinRef.current?.focus(); };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sending.current || wait > 0) return;
    const p = ten(phone);
    if (p.length !== 10) { setError(W.phone); return; }
    if (!/^\d{4}$/.test(pin)) { setError(W.pin); return; }
    sending.current = true; setBusy(true); setError('');
    try {
      // Asked as a signed-out caller, whatever else is kept on this phone.
      const { data, error: rpcErr } = await supabase.rpc('flow_floor_login', { p_phone: p, p_pin: pin }).setHeader('Authorization', `Bearer ${SUPABASE_ANON_KEY}`);
      const res = (data ?? null) as Answer | null;
      if (!alive.current) return;
      if (rpcErr || !res) { setError(W.offline); return; }
      if (!res.ok || !res.token) {
        setPin('');
        if (res.reason === 'blocked') setError(W.blocked);
        else if (res.reason === 'wait') setWait(Math.max(1, res.seconds ?? 1));
        else if (res.reason === 'wrong') { setError(W.wrong); setWait(res.seconds ?? 0); }
        else setError(W.offline);
        return;
      }
      const names = (res.people ?? []).map(x => (x.name ?? '').trim()).filter(Boolean);
      write([{ phone: p, name: names.join(', ') || p }, ...read().filter(k => k.phone !== p)]);
      markFloorDevice(true);
      setFloorSession({ token: res.token, phone: p });   // the app now shows this number's floor screens
    } catch { if (alive.current) setError(W.offline); }
    finally { sending.current = false; if (alive.current) setBusy(false); }
  };

  const off = busy || wait > 0;
  return (
    <form onSubmit={submit} noValidate>
      {numbers.length > 0 && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 14 }}>
        {numbers.map(k => <button key={k.phone} type="button" aria-pressed={phone === k.phone} onClick={() => pick(k)}
          style={{ ...S.btnGhost, minHeight: 44, borderRadius: 999, fontSize: 14, maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', ...(phone === k.phone ? { border: `1px solid ${T.ac}`, color: T.ac2, background: T.ac3 } : {}) }}>{k.name}</button>)}
        <button type="button" onClick={() => pick(null)} style={{ ...S.btnGhost, minHeight: 44, borderRadius: 999, fontSize: 14 }}>दूसरा नंबर · Other</button>
      </div>}
      <div style={{ marginBottom: 14 }}>
        <label htmlFor="floor-phone" style={label}>मोबाइल नंबर · Phone number</label>
        <input id="floor-phone" name="floor-phone" type="tel" inputMode="numeric" autoComplete="tel-national" maxLength={16} placeholder="10 अंक · 10 digits" value={phone}
          onChange={e => { setPhone(ten(e.target.value)); setError(''); }} style={inp} />
      </div>
      <div style={{ marginBottom: 18 }}>
        <label htmlFor="floor-pin" style={label}>पिन · PIN</label>
        {/* Plain text drawn as dots, not type="password": a browser must never offer to save a PIN on a phone people share. */}
        <input id="floor-pin" ref={pinRef} name="floor-pin" type="text" inputMode="numeric" autoComplete="off" maxLength={4} placeholder="••••" enterKeyHint="go" value={pin}
          onChange={e => { setPin(e.target.value.replace(/\D/g, '').slice(0, 4)); setError(''); }}
          style={{ ...inp, textAlign: 'center', fontSize: 24, letterSpacing: '0.5em', WebkitTextSecurity: 'disc' } as React.CSSProperties} />
      </div>
      {wait > 0 && <div role="status" style={{ background: T.glass2, border: `1px solid ${T.bd2}`, borderRadius: 10, padding: '10px 14px', fontSize: 13, color: T.yl, marginBottom: 14 }}>{wait} सेकंड रुकें, फिर कोशिश करें। · Wait {wait} seconds, then try again.</div>}
      {ended && !error && wait <= 0 && <div role="status" style={{ background: T.glass2, border: `1px solid ${T.bd2}`, borderRadius: 10, padding: '10px 14px', fontSize: 13, color: T.tx2, marginBottom: 14 }}>{W.ended}</div>}
      {error && <div role="alert" style={{ background: 'rgba(239,68,68,.08)', border: '1px solid rgba(239,68,68,.2)', borderRadius: 10, padding: '10px 14px', fontSize: 13, color: T.re, marginBottom: 14 }}>{error}</div>}
      <button type="submit" disabled={off} style={{ width: '100%', padding: 16, borderRadius: 12, border: 'none', cursor: off ? 'default' : 'pointer', fontSize: 15, fontWeight: 600, fontFamily: T.sora, color: '#fff', background: `linear-gradient(135deg, ${T.ac}, ${T.bl})`, boxShadow: `0 8px 24px ${T.ac44}`, transition: 'all .2s', filter: off ? 'brightness(0.7)' : 'none', pointerEvents: off ? 'none' : 'auto' }}>
        {busy ? 'खुल रहा है… · Signing in…' : 'अंदर जाएँ · Sign in'}
      </button>
      <div style={{ marginTop: 12, fontSize: 12, color: T.tx3, textAlign: 'center', lineHeight: 1.5 }}>पिन भूल गए? एडमिन से नया पिन लें। · Forgot the PIN? Ask admin for a new one.</div>
      <div style={{ marginTop: 2, textAlign: 'center' }}><button type="button" onClick={onStaff} style={link}>← Staff sign-in (email)</button></div>
    </form>
  );
}
