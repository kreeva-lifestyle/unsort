// Why the sign-in card offers no Face ID on this device, and where to turn it on (owner, 30 Dec 2026: "where
// is the face ID option?" — it had been switched off on that PC, and setting it up again had not worked).
// Shown on the email form only when the device has a Face ID / Windows Hello / Touch ID prompt at all. The
// Face ID card is in DailyWork's My Profile, so with Playbook picked the directions start with switching.
import { useEffect, useState } from 'react';
import { T } from '../../lib/theme';
import { bioPrompt } from '../../lib/bioPrompt';
import { getFaceIdEnrollment, hasStoredSession, getFaceIdFails, FACE_ID_MAX_FAILS } from '../../lib/faceId';
import { supportedWithin } from '../../lib/faceIdDiag';
import { useDivision } from '../../lib/division';

export default function FaceIdOffNote() {
  const [can, setCan] = useState(false);
  const division = useDivision();
  useEffect(() => { let alive = true; void supportedWithin(1500, false).then(ok => { if (alive) setCan(ok); }); return () => { alive = false; }; }, []);
  if (!can) return null;
  const { device } = bioPrompt();
  const enr = getFaceIdEnrollment();
  const text = !enr ? `Face ID is off on ${device}. After you sign in, ${division === 'playbook' ? 'switch to DailyWork, then ' : ''}turn it on in Settings → My Profile → Face ID Login.`
    : getFaceIdFails() >= FACE_ID_MAX_FAILS ? `Face ID is paused on ${device} after ${FACE_ID_MAX_FAILS} tries that didn’t pass. Sign in with email — Face ID is offered again next time.`
    : !hasStoredSession() ? `Face ID needs one email sign-in first: the saved session on ${device} has ended. It’s offered again after that.`
    : null;
  if (!text) return null;
  return (
    <div role="note" style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: 12, color: T.tx2, lineHeight: 1.5, background: T.glass2, border: `1px solid ${T.bd2}`, borderRadius: 10, padding: '10px 12px', marginBottom: 14 }}>
      <svg viewBox="0 0 24 24" aria-hidden="true" style={{ width: 16, height: 16, flexShrink: 0, marginTop: 1, fill: 'none', stroke: T.tx3, strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' }}>
        <path d="M3 8V6a3 3 0 013-3h2M16 3h2a3 3 0 013 3v2M21 16v2a3 3 0 01-3 3h-2M8 21H6a3 3 0 01-3-3v-2" />
        <path d="M9 9.5v1M15 9.5v1M9 15.2a4.2 4.2 0 006 0" />
      </svg>
      <span>{text}</span>
    </div>
  );
}
