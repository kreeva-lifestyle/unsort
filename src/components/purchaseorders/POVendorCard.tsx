// The vendor on the PO form once one is picked from Contacts (owner, 27 Dec
// 2026: the phone design's vendor card, built on the owner's "Build those 4
// design touches"): initials, the name and the phone Contacts has, and Change
// to pick another one. On a revision the vendor stays as raised, so the card
// shows a lock instead. Presentation only: POFormHeader decides what Change does.
import type { ReactNode } from 'react';
import { T, alpha } from '../../lib/theme';
import { chip } from './poFormStyle';

const initials = (name: string) => {
  const w = name.trim().split(/\s+/).filter(Boolean);
  return (w.length > 1 ? w[0][0] + w[1][0] : (w[0] ?? '').slice(0, 2)).toUpperCase();
};

export default function POVendorCard({ name, phone, lock, onChange }: { name: string; phone: string; lock?: ReactNode; onChange?: () => void }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
      <div aria-hidden="true" style={{ width: 40, height: 40, flexShrink: 0, borderRadius: '50%', background: alpha(T.ac, 0.22), display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: T.sora, fontWeight: 700, fontSize: 14, color: T.tx }}>{initials(name)}</div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 16, fontWeight: 600, color: T.tx, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</div>
        <div style={{ fontSize: 13, color: T.tx2, fontFamily: phone ? T.mono : T.sans, marginTop: 2 }}>{phone || 'No phone number'}</div>
      </div>
      {lock
        ? <span style={{ color: T.tx2, display: 'inline-flex', flexShrink: 0 }}>{lock}</span>
        : <button type="button" onClick={onChange} aria-label="Change vendor" style={chip}>Change</button>}
    </div>
  );
}
