// Add / Edit Item: each part of the category as Present, Missing or Damaged (moved out of Inventory.tsx with
// the form, 29 Dec 2026). A tap moves a part on: Present → Missing → Damaged → Present. Each part is a
// full-width button, so it is an easy tap on a phone.
import type React from 'react';
import { T, S, alpha } from '../../lib/theme';

type Comp = { id: string; name: string };
const quick: React.CSSProperties = { padding: '4px 12px', borderRadius: 6, fontSize: 11, fontWeight: 600, cursor: 'pointer', minHeight: 36 };

export default function ItemCompStatus({ status, comps, missing, damaged, setMissing, setDamaged }: {
  status: string;
  comps: Comp[];
  missing: Set<string>;
  damaged: Set<string>;
  setMissing: (s: Set<string>) => void;
  setDamaged: (s: Set<string>) => void;
}) {
  if ((status !== 'unsorted' && status !== 'damaged') || comps.length === 0) return null;
  const all = () => new Set(comps.map(c => c.id));
  return (
    <div style={{ marginBottom: 14 }}>
      <label style={S.fLabel}>Component Status <span style={{ fontWeight: 400, textTransform: 'none', letterSpacing: 0 }}>(tap to change: Present → Missing → Damaged)</span></label>
      {status === 'unsorted' && <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
        <button type="button" onClick={() => { setMissing(new Set()); setDamaged(new Set()); }} style={{ ...quick, border: `1px solid ${alpha(T.gr, 0.2)}`, background: alpha(T.gr, 0.06), color: T.gr }}>All Present</button>
        <button type="button" onClick={() => { setMissing(all()); setDamaged(new Set()); }} style={{ ...quick, border: `1px solid ${alpha(T.yl, 0.2)}`, background: alpha(T.yl, 0.06), color: T.yl }}>All Missing</button>
      </div>}
      {status === 'damaged' && <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
        <button type="button" onClick={() => { setDamaged(all()); setMissing(new Set()); }} style={{ ...S.btnDanger, ...quick }}>Mark All Damaged</button>
        <button type="button" onClick={() => { setDamaged(new Set()); setMissing(new Set()); }} style={{ ...S.btnGhost, ...quick }}>Reset All</button>
      </div>}
      <div style={{ background: T.s2, border: `1px solid ${T.bd}`, borderRadius: T.r, padding: 8 }}>
        {comps.map(c => {
          const isMissing = missing.has(c.id), isDamaged = damaged.has(c.id);
          const state = isDamaged ? 'damaged' : isMissing ? 'missing' : 'present';
          const cycle = () => {
            const m = new Set(missing), d = new Set(damaged);
            if (state === 'present') { m.add(c.id); d.delete(c.id); }
            else if (state === 'missing') { m.delete(c.id); d.add(c.id); }
            else { m.delete(c.id); d.delete(c.id); }
            setMissing(m); setDamaged(d);
          };
          const clr = isDamaged ? T.re : isMissing ? T.yl : T.gr;
          const tint = isDamaged || isMissing;
          return (
            <button key={c.id} type="button" onClick={cycle} style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', minHeight: 40, padding: '7px 10px', borderRadius: 6, cursor: 'pointer', marginBottom: 3, background: tint ? alpha(clr, 0.08) : 'transparent', border: `1px solid ${tint ? alpha(clr, 0.3) : 'transparent'}`, font: 'inherit', textAlign: 'left', transition: 'background .12s, border-color .12s' }}>
              <span style={{ width: 8, height: 8, borderRadius: '50%', background: clr, flexShrink: 0 }} />
              <span style={{ fontSize: 12, color: state === 'present' ? T.tx : clr, flex: 1 }}>{c.name}</span>
              <span style={{ fontSize: 10, fontWeight: 600, color: clr, textTransform: 'uppercase' }}>{state}</span>
            </button>
          );
        })}
      </div>
      {missing.size > 0 && <p style={{ fontSize: 11, color: T.yl, marginTop: 5 }}>{missing.size} missing</p>}
      {damaged.size > 0 && <p style={{ fontSize: 11, color: T.re, marginTop: 3 }}>{damaged.size} damaged</p>}
      {status === 'unsorted' && missing.size === comps.length && damaged.size === 0 && <p style={{ fontSize: 11, color: T.re, marginTop: 5, background: alpha(T.re, 0.06), border: `1px solid ${alpha(T.re, 0.15)}`, borderRadius: 6, padding: '6px 10px' }}>All missing — change status to "Damaged" or deselect some.</p>}
    </div>
  );
}
