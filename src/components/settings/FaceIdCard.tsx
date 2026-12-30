// Face ID on this device, in My Profile (rebuilt 30 Dec 2026: a Windows PC could not turn it back on, the
// only way to retry was to switch it off first, and a failure was a toast that vanished). Set up, Test (does
// the prompt answer?), Set up again (the old record stays if the new one fails) and Turn off. While the
// prompt waits, the card names the device's own prompt and says where to find it (useFaceIdHelp); a failure
// stays on the card in red until the next try, and goes to Settings → Error Logs with its details.
import { useEffect, useRef, useState } from 'react';
import { T, S, alpha } from '../../lib/theme';
import { friendlyError } from '../../lib/friendlyError';
import { bioPrompt } from '../../lib/bioPrompt';
import { getFaceIdEnrollment, enrollFaceId, verifyFaceId, disableFaceId, logFaceIdFail, type FaceIdEnrollment } from '../../lib/faceId';
import { useFaceIdHelp } from '../login/useFaceIdHelp';
import { useDivision } from '../../lib/division';

type Ask = (o: { title: string; message: string; confirmLabel?: string; danger?: boolean }) => Promise<boolean>;
type Profile = { id?: string; email?: string | null; full_name?: string | null } | null | undefined;
const mine = (userId?: string): FaceIdEnrollment | null => { const e = getFaceIdEnrollment(); return e && userId && e.userId === userId ? e : null; };

export default function FaceIdCard({ profile, addToast, ask, active = true }: { profile: Profile; addToast: (msg: string, type?: string) => void; ask: Ask; active?: boolean }) {
  const bio = bioPrompt();
  const [rec, setRec] = useState<FaceIdEnrollment | null>(() => mine(profile?.id));
  const [busy, setBusy] = useState<null | 'setup' | 'test'>(null);
  const [error, setError] = useState('');
  const ctrl = useRef<AbortController | null>(null);
  const help = useFaceIdHelp(busy !== null, 'profile');
  const division = useDivision();
  // Derived from the loaded profile, not a mount-time read that ran before the profile existed.
  useEffect(() => { setRec(mine(profile?.id)); }, [profile?.id]);
  // Leaving My Profile stops a waiting prompt: on unmount, and when Settings is hidden — another page, or a
  // switch to Playbook (Settings stays mounted, so the prompt and its Cancel would otherwise wait out of sight).
  useEffect(() => () => ctrl.current?.abort(), []);
  useEffect(() => { if (!active || division !== 'dailywork') ctrl.current?.abort(); }, [active, division]);

  const run = async (kind: 'setup' | 'test') => {
    if (ctrl.current || !profile?.id) return;
    const c = new AbortController(); ctrl.current = c;
    setBusy(kind); setError('');
    const t0 = Date.now();
    try {
      const res = kind === 'setup'
        ? await enrollFaceId({ id: profile.id, email: profile.email, full_name: profile.full_name }, c.signal)
        : await verifyFaceId(c.signal, undefined, false);
      if (res.ok) {
        setRec(mine(profile.id));
        addToast(kind === 'setup' ? `Face ID is on for ${bio.device}` : `Face ID works on ${bio.device}`, 'success');
        return;
      }
      if (c.signal.aborted && res.code === 'aborted') return;   // the person's own Cancel, or leaving the page
      logFaceIdFail(kind === 'setup' && rec ? 'resetup' : kind, res.code, t0, res.detail);
      setError(res.error); addToast(res.error, 'error');
    } catch (e) { const m = friendlyError(e); setError(m); addToast(m, 'error'); }
    finally { if (ctrl.current === c) ctrl.current = null; setBusy(null); }
  };

  const turnOff = async () => {
    if (!await ask({ title: 'Turn off Face ID?', message: `Face ID will be off on ${bio.device}: signing out will log you out fully, and the sign-in page will offer email only. Turning it back on needs ${bio.name} to open.`, confirmLabel: 'Turn off', danger: true })) return;
    if (!disableFaceId()) { addToast('Could not turn off Face ID — storage is blocked on this device', 'error'); return; }
    setRec(null); setError('');
    addToast(`Face ID is off on ${bio.device}`, 'success');
  };

  const btn = (base: React.CSSProperties, off: boolean): React.CSSProperties => ({ ...base, opacity: off ? 0.5 : 1, pointerEvents: off ? 'none' : 'auto' });
  const waiting = `Waiting for ${bio.name}…`;
  const since = rec ? new Date(rec.enrolledAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '';
  const chip = (on: boolean): React.CSSProperties => ({ fontSize: 9, padding: '2px 8px', borderRadius: 4, fontWeight: 600, textTransform: 'uppercase', letterSpacing: 0.5, background: on ? alpha(T.gr, 0.12) : T.glass2, color: on ? T.gr : T.tx3 });
  return (
    <div style={{ background: alpha(T.bl, 0.05), border: `1px solid ${alpha(T.bl, 0.15)}`, borderRadius: 8, padding: 14, marginBottom: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
        <div style={{ fontSize: 11, fontWeight: 600, color: T.bl, fontFamily: T.sora }}>Face ID Login</div>
        <span style={chip(!!rec)}>{rec ? '✓ On' : 'Off'}</span>
      </div>
      <div style={{ fontSize: 11, color: T.tx3, lineHeight: 1.5, marginBottom: 10 }}>
        Unlock the app with {bio.name} on {bio.device}. Signing out then keeps your session locked behind Face ID instead of logging you out fully.
      </div>

      {rec && (
        <div style={{ background: alpha(T.gr, 0.08), border: `1px solid ${alpha(T.gr, 0.2)}`, borderRadius: 6, padding: '8px 10px', fontSize: 12, color: T.gr, marginBottom: 10 }}>
          On for {bio.device}{since ? ` since ${since}` : ''}{rec.provider ? ` · passkey kept in ${rec.provider}` : ''}. The sign-in page offers Face ID.
        </div>
      )}
      {!rec && help.supported === null && <div style={{ fontSize: 12, color: T.tx3, marginBottom: 10 }}>Checking {bio.device}…</div>}

      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        {rec ? (<>
          <button type="button" className="touch44" onClick={() => void run('test')} style={btn(S.btnGhost, busy !== null)}>{busy === 'test' ? waiting : 'Test Face ID'}</button>
          <button type="button" className="touch44" onClick={() => void run('setup')} style={btn(S.btnGhost, busy !== null)}>{busy === 'setup' ? waiting : 'Set up again'}</button>
          {!busy && <button type="button" className="touch44" onClick={() => void turnOff()} style={S.btnDanger}>Turn off</button>}
        </>) : help.supported !== null && (
          <button type="button" className="touch44" onClick={() => void run('setup')} style={btn(help.supported ? S.btnPrimary : S.btnGhost, busy !== null || !profile?.id)}>
            {busy ? waiting : help.supported ? 'Set up Face ID' : 'Try anyway'}
          </button>
        )}
        {busy && <button type="button" className="touch44" onClick={() => ctrl.current?.abort()} style={{ ...S.btnGhost, color: T.tx3 }}>Cancel</button>}
      </div>

      {[help.line, help.ext].filter(Boolean).map(l => <div key={l} role="status" style={{ fontSize: 12, color: T.tx2, lineHeight: 1.5, marginTop: 10 }}>{l}</div>)}
      {error && <div role="alert" style={{ ...S.errorBox, fontSize: 12, lineHeight: 1.5, marginTop: 10 }}>{error}</div>}
    </div>
  );
}
