// Settings → Listing AI → "Costing labels" (owner, 27 Dec 2026: "the setting
// for this to choose the model should be there"). Which Claude model and
// effort label the costing lines the rules cannot place (costing-kinds edge
// function, costingKinds.ts). Saved in app_settings.costing_kinds_ai; the
// edge function reads it on every call. Default: Haiku 5.5 at low effort —
// the task is one word per line, so a dearer model rarely changes the answer.
import { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabase';
import { T, S, alpha } from '../../lib/theme';
import { friendlyError } from '../../lib/friendlyError';
import { HAIKU, SONNET, OPUS, currentModel } from '../../lib/claudeModels';

const COSTING_AI_KEY = 'costing_kinds_ai';
const MODELS = [
  { id: HAIKU, name: 'Haiku 5.5 — Cheapest', desc: 'Recommended. A fraction of a paisa per sheet; plenty for naming a line Fabric, Material or Jobwork.' },
  { id: SONNET, name: 'Sonnet 5.6 — Balanced', desc: 'About 20× the cost of Haiku. Try it if odd line names keep getting the wrong label.' },
  { id: OPUS, name: 'Opus 5.6 — Most careful', desc: 'About 40× the cost of Haiku. Rarely worth it for this.' },
];
const EFFORTS = [
  { id: 'low', name: 'Low' }, { id: 'medium', name: 'Medium' }, { id: 'high', name: 'High' }, { id: '', name: 'Model default' },
];
type Choice = { model: string; effort: string };
const DEFAULT: Choice = { model: HAIKU, effort: 'low' };

export default function CostingAiCard({ addToast }: { addToast: (m: string, t?: string) => void }) {
  const [saved, setSaved] = useState<Choice | null>(null);
  const [saving, setSaving] = useState('');
  const [err, setErr] = useState('');
  const load = () => {
    setErr('');
    supabase.from('app_settings').select('value').eq('key', COSTING_AI_KEY).maybeSingle().then(({ data, error }) => {
      if (error) { setErr(friendlyError(error)); return; }
      const v = (data?.value ?? {}) as Partial<Choice>;
      const model = currentModel(String(v.model ?? ''));  // an older model shows as its tier's current one
      setSaved({ model: MODELS.some(m => m.id === model) ? model : DEFAULT.model, effort: EFFORTS.some(e => e.id === v.effort) ? v.effort! : DEFAULT.effort });
    });
  };
  useEffect(load, []);
  const save = async (patch: Partial<Choice>, what: string) => {
    if (!saved || saving) return;
    const next = { ...saved, ...patch };
    if (next.model === saved.model && next.effort === saved.effort) return;
    setSaving(what);
    const { error } = await supabase.from('app_settings').upsert({ key: COSTING_AI_KEY, value: next, updated_at: new Date().toISOString() }, { onConflict: 'key' });
    setSaving('');
    if (error) { addToast(friendlyError(error), 'error'); return; }
    setSaved(next);
    addToast('Costing labels AI saved — used from the next sheet save', 'success');
  };
  const box: React.CSSProperties = { background: 'rgba(255,255,255,0.02)', border: `1px solid ${T.bd}`, borderRadius: 10, padding: '12px 16px', marginBottom: 14 };
  const head: React.CSSProperties = { fontSize: 11, fontWeight: 600, color: T.tx3, textTransform: 'uppercase', letterSpacing: '0.06em' };
  return (
    <div style={box}>
      <div style={{ ...head, marginBottom: 4 }}>Costing labels — AI model</div>
      <div style={{ fontSize: 11, color: T.tx3, lineHeight: 1.5, marginBottom: 10 }}>
        Product Costing labels each line Fabric, Material or Jobwork from your own choices, your orders and the line's words. Only a name none of those recognise is sent to this model.
      </div>
      {err && <div role="alert" style={{ background: 'rgba(239,68,68,.08)', border: '1px solid rgba(239,68,68,.2)', borderRadius: 6, padding: '8px 10px', fontSize: 11, color: T.re, marginBottom: 10 }}>
        {err} <button type="button" onClick={load} style={{ ...S.btnGhost, ...S.btnSm, marginLeft: 6 }}>Retry</button></div>}
      {!saved && !err && <div style={{ fontSize: 11, color: T.tx3 }}>Loading…</div>}
      {saved && <>
        <div role="radiogroup" aria-label="Costing labels model">
          {MODELS.map(m => {
            const on = m.id === saved.model;
            return (
              <button key={m.id} type="button" role="radio" aria-checked={on} onClick={() => save({ model: m.id }, m.id)}
                style={{ display: 'flex', alignItems: 'flex-start', gap: 10, width: '100%', textAlign: 'left', padding: '10px 12px', borderRadius: 8, marginBottom: 6, minHeight: 44, cursor: on ? 'default' : 'pointer',
                  border: `1px solid ${on ? alpha(T.ac, 0.35) : T.bd}`, background: on ? alpha(T.ac, 0.06) : 'transparent', opacity: saving && saving !== m.id ? 0.5 : 1, pointerEvents: saving ? 'none' : 'auto' }}>
                <span aria-hidden style={{ width: 8, height: 8, borderRadius: '50%', background: on ? T.ac2 : 'rgba(255,255,255,.12)', flexShrink: 0, marginTop: 5 }} />
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 12, fontWeight: 600, color: on ? T.ac2 : T.tx }}>{m.name}{saving === m.id && <span style={{ fontSize: 10, color: T.tx3, fontWeight: 400 }}> · Saving…</span>}</span>
                  <span style={{ display: 'block', fontSize: 11, color: T.tx3, marginTop: 2, lineHeight: 1.5 }}>{m.desc}</span>
                </span>
              </button>
            );
          })}
        </div>
        <div style={{ ...head, margin: '12px 0 8px' }}>Effort</div>
        <div role="radiogroup" aria-label="Costing labels effort" style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {EFFORTS.map(e => {
            const on = e.id === saved.effort;
            return (
              <button key={e.id || 'default'} type="button" role="radio" aria-checked={on} onClick={() => save({ effort: e.id }, `e:${e.id}`)}
                style={{ minHeight: 44, padding: '6px 12px', borderRadius: 8, border: `1px solid ${on ? alpha(T.ac, 0.35) : T.bd}`, background: on ? alpha(T.ac, 0.06) : 'transparent', color: on ? T.ac2 : T.tx2, fontSize: 12, fontWeight: 600, cursor: 'pointer', opacity: saving && saving !== `e:${e.id}` ? 0.5 : 1, pointerEvents: saving ? 'none' : 'auto' }}>
                {saving === `e:${e.id}` ? 'Saving…' : e.name}
              </button>
            );
          })}
        </div>
      </>}
    </div>
  );
}
