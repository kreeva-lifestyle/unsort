// "Which pieces get work" (canvas board "Admin: which pieces are cut and
// stitched"). Set once. Kind, type and pieces come from the master sheet;
// each box says what happens to that piece here. A tap changes it: Cut +
// stitch → Stitch only → No work. This only fills the cutting and stitching
// cards of a NEW pipeline; a piece with no work skips both and goes straight
// to QC.
import { useEffect, useMemo, useState } from 'react';
import { T, S, alpha } from '../../../lib/theme';
import { friendlyError } from '../../../lib/friendlyError';
import { useProductCatalog } from '../../../hooks/useProductCatalog';
import { TYPES, TYPE_LABEL, WORKS, WORK_LABEL, kindOf, loadRules, piecesOf, saveRules, typeOf, workOf, type GType, type Rules, type Work } from './workRules';
import type { Toast } from './FlowSetup';

const note = { fontSize: 12, color: T.tx2, lineHeight: 1.55 } as const;
const COLOR: Record<Work, string> = { both: T.ac2, stitch: T.bl, none: T.tx3 };
const title = (s: string) => s.charAt(0) + s.slice(1).toLowerCase();

export default function WorkRules({ addToast }: { addToast: Toast }) {
  const { index, error: catErr } = useProductCatalog();
  const [rules, setRules] = useState<Rules | null>(null);
  const [error, setError] = useState('');
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [kind, setKind] = useState('');
  const load = () => { loadRules().then(r => { setRules(r); setError(''); setDirty(false); }).catch(e => setError(friendlyError(e))); };
  useEffect(load, []);

  // The sheet's kinds, biggest first: for each, the types it comes in and the pieces seen for each type.
  const kinds = useMemo(() => {
    const m = new Map<string, { n: number; by: Map<GType, Set<string>> }>();
    for (const p of index?.all ?? []) {
      const k = kindOf(p), parts = piecesOf(p);
      if (!k || !parts.length) continue;
      const cur = m.get(k) ?? { n: 0, by: new Map<GType, Set<string>>() }, set = cur.by.get(typeOf(p)) ?? new Set<string>();
      parts.forEach(c => set.add(c)); cur.by.set(typeOf(p), set); cur.n++; m.set(k, cur);
    }
    return [...m.entries()].sort((a, b) => b[1].n - a[1].n).map(([name, v]) => ({ name, types: TYPES.filter(t => v.by.has(t)), by: v.by }));
  }, [index]);
  const cur = kinds.find(k => k.name === kind) ?? kinds[0];
  const pieces = cur ? [...new Set(cur.types.flatMap(t => [...cur.by.get(t)!]))] : [];

  const tap = (type: GType, piece: string) => {
    if (!rules || !cur) return;
    const next = WORKS[(WORKS.indexOf(workOf(rules, cur.name, type, piece)) + 1) % WORKS.length];
    setRules({ ...rules, [cur.name]: { ...rules[cur.name], [type]: { ...rules[cur.name]?.[type], [piece]: next } } });
    setDirty(true);
  };
  const save = async () => {
    if (!rules || saving) return;
    setSaving(true);
    try { await saveRules(rules); setDirty(false); addToast('Work rules saved', 'success'); }
    catch (e) { addToast(friendlyError(e), 'error'); } finally { setSaving(false); }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <span style={note}>Kind, type and pieces come from the design. This only fills the cutting and stitching cards of a new pipeline.</span>
      {(error || catErr) && <div style={{ background: 'rgba(239,68,68,.08)', border: '1px solid rgba(239,68,68,.2)', borderRadius: 6, padding: '8px 10px', fontSize: 11, color: T.re }}>{error || catErr} {error && <button type="button" onClick={load} style={{ ...S.btnGhost, ...S.btnSm, marginLeft: 8 }}>Retry</button>}</div>}
      {(!rules || !index) && !error && !catErr && <div style={{ padding: 30, textAlign: 'center', color: T.tx3, fontSize: 12 }}>Loading…</div>}
      {rules && cur && <>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {kinds.map(k => <button key={k.name} type="button" aria-pressed={cur.name === k.name} onClick={() => setKind(k.name)}
            style={{ ...S.btnGhost, minHeight: 44, borderRadius: 999, ...(cur.name === k.name ? { border: `1px solid ${T.ac}`, color: T.ac2, background: T.ac3 } : {}) }}>{title(k.name)}</button>)}
        </div>
        <div style={{ border: `1px solid ${T.bd}`, borderRadius: 10, background: T.glass1, overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed', minWidth: 92 + cur.types.length * 86 }}>
            <thead><tr>
              <th style={{ ...S.thStyle, textAlign: 'left', width: 92, padding: '9px 6px 9px 12px', whiteSpace: 'normal' }}>{title(cur.name)}</th>
              {cur.types.map(t => <th key={t} style={{ ...S.thStyle, textAlign: 'center', padding: '9px 4px', letterSpacing: '0.04em', whiteSpace: 'normal' }}>{TYPE_LABEL[t]}</th>)}
            </tr></thead>
            <tbody>
              {pieces.map(c => (
                <tr key={c}>
                  <td style={{ ...S.tdStyle, color: T.tx, fontWeight: 500, padding: '8px 6px 8px 12px', overflowWrap: 'anywhere' }}>{title(c)}</td>
                  {cur.types.map(t => {
                    if (!cur.by.get(t)!.has(c)) return <td key={t} style={{ ...S.tdStyle, textAlign: 'center', color: T.tx3 }}>—</td>;
                    const w = workOf(rules, cur.name, t, c);
                    return (
                      <td key={t} style={{ ...S.tdStyle, padding: '5px 3px', textAlign: 'center' }}>
                        <button type="button" onClick={() => tap(t, c)} aria-label={`${title(c)}, ${TYPE_LABEL[t]}: ${WORK_LABEL[w]}. Tap to change.`}
                          style={{ minHeight: 44, width: '100%', padding: '4px 2px', borderRadius: 8, border: `1px solid ${alpha(COLOR[w], 0.3)}`, background: alpha(COLOR[w], w === 'none' ? 0.05 : 0.1), color: COLOR[w], fontSize: 12, fontWeight: 600, fontFamily: 'inherit', cursor: 'pointer' }}>{WORK_LABEL[w]}</button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <span style={note}>Tap a box to change it. A piece with no work skips cutting and stitching and goes straight to QC. Pipelines already made keep their cards.</span>
        <button type="button" onClick={() => void save()} style={{ ...S.btnPrimary, minHeight: 44, alignSelf: 'flex-start', opacity: saving || !dirty ? 0.5 : 1, pointerEvents: saving || !dirty ? 'none' : 'auto' }}>{saving ? 'Saving…' : 'Save rules'}</button>
      </>}
      {rules && index && !cur && <div style={{ padding: 30, textAlign: 'center', color: T.tx3, fontSize: 12 }}>The master sheet has no designs with pieces yet.</div>}
    </div>
  );
}
