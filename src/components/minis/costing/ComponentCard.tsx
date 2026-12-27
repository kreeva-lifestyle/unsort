// One MAIN COMPONENT as a collapsible card (owner-approved redesign): the
// header shows name + total and folds the body away; expanded, each sub is
// a READABLE row (name, supplier · code, cheaper-supplier nudge, qty × rate,
// cost) that opens the LineSheet editor on tap — no grid of open inputs.
// A line whose supplier, fabric and code carry another price elsewhere on the
// sheet says so in yellow (costingClash — owner, 27 Dec 2026), here and in its sheet.
// Same data shapes as before; only the screens changed.
import { useState, useEffect } from 'react';
import { T, S } from '../../../lib/theme';
import {
  CostingComponent, CostingLibrary, blankSub,
  selectedSupplier, subCost, componentCost, money, subProblems, cheaperAlt, num,
} from './costingModel';
import { KindTag } from './KindPick';
import LineSheet from './LineSheet';
import SubChips, { SubPreset } from './SubChips';
import SuggestInput from '../../ui/SuggestInput';
import { numericKeyDown } from '../../../lib/numericInput';
import { cloneSub, templateFor, type ComponentTemplate } from './costingTemplates';
import StitchRateHistory from './StitchRateHistory';
import type { StitchChange } from './stitchHistory';
import type { RateClashes } from './costingClash';

const BAD = '1px solid rgba(239,68,68,.55)';

export default function ComponentCard({ comp, idx, library, topSubs, defaultOpen, openRequest = 0, bare = false, stitch, clashes, onChange, onRemove }: {
  comp: CostingComponent;
  idx: number;
  library: CostingLibrary;
  topSubs: SubPreset[];
  defaultOpen: boolean;
  /** Phone component page: no fold header or card frame, body always shown. */
  bare?: boolean;
  /** Bumped by the editor on every failed Save/document attempt that names a
   *  line in this card, so a tapped problem always finds its row unfolded. */
  openRequest?: number;
  /** This component's stitch rate history (stitchHistory.ts), shown under the rate. */
  stitch?: { changes: StitchChange[] | undefined; failed: boolean };
  /** The sheet's same-supplier-same-fabric price differences (costingClash), keyed `${idx}.${line}`. */
  clashes?: RateClashes;
  onChange: (next: CostingComponent) => void;
  onRemove: () => void;
}) {
  const [open, setOpen] = useState(defaultOpen);
  useEffect(() => { if (openRequest) setOpen(true); }, [openRequest]);
  const [lineFor, setLineFor] = useState<number | null>(null);
  // Garment template (owner's ask): a component with nothing typed yet can
  // start from the usual lines of LEHANGA / BLOUSE / TOP… in one tap. The
  // note stays until the first edit so the copied rates get a look.
  const [copiedFrom, setCopiedFrom] = useState<string | null>(null);
  const isBlank = (s: ReturnType<typeof blankSub>) => !s.name.trim() && !String(s.qty).trim() && s.suppliers.every(x => !x.name.trim() && !String(x.rate).trim());
  const fresh = comp.subs.every(isBlank);
  const named = templateFor(library, comp.name);
  const applyTemplate = (t: ComponentTemplate) => { onChange({ ...comp, name: t.name, subs: t.subs.map(cloneSub) }); setCopiedFrom(t.source === 'common' ? `${t.sheets} sheets (latest rates)` : t.sku); };
  const chip = (active: boolean): React.CSSProperties => ({ ...S.btnGhost, ...S.btnSm, minHeight: 32, padding: '5px 12px', fontSize: 11, borderRadius: 999, ...(active ? { borderColor: T.ac3, color: T.ac2, background: T.ac3 } : {}) });

  const patchSub = (i: number, next: ReturnType<typeof blankSub>) => {
    setCopiedFrom(null);
    onChange({ ...comp, subs: comp.subs.map((s, j) => (j === i ? next : s)) });
  };
  const removeSub = (i: number) => { setCopiedFrom(null); onChange({ ...comp, subs: comp.subs.filter((_, j) => j !== i) }); };
  const addLine = (s?: ReturnType<typeof blankSub>) => {
    setCopiedFrom(null);
    // "+ Add line" on a component that still has an untouched blank line
    // (every new component starts with one) opens THAT line instead of
    // stacking a second empty row.
    const blankAt = s ? -1 : comp.subs.findIndex(isBlank);
    if (blankAt >= 0) { setLineFor(blankAt); return; }
    onChange({ ...comp, subs: [...comp.subs, s ?? blankSub()] });
    setLineFor(comp.subs.length);   // open the fresh line straight away
  };
  // Nothing is red until the user has started: a fresh component shows
  // neutral prompts, and the save-time problem list flags it (openRequest).
  const flagged = openRequest > 0;

  return (
    <div data-fx={`cost-f-${idx}`} style={bare ? undefined : { border: `1px solid ${T.bd}`, borderRadius: 14, background: 'rgba(255,255,255,0.02)', marginBottom: 10, overflow: 'hidden' }}>
      {/* Header: tap to fold/unfold */}
      {!bare && <div onClick={() => setOpen(o => !o)} role="button"
        style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '12px 14px', cursor: 'pointer', minHeight: 44 }}>
        <span style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: comp.name.trim() ? T.tx2 : flagged || !fresh ? T.re : T.tx3 }}>
          {comp.name.trim() || `Component ${idx + 1} — name it`}
        </span>
        {num(comp.stitch_rate) > 0 && <span style={{ marginLeft: 'auto', fontSize: 10, fontWeight: 600, color: T.yl, fontFamily: T.mono, whiteSpace: 'nowrap' }}>stitch {money(num(comp.stitch_rate))}</span>}
        <span style={{ marginLeft: num(comp.stitch_rate) > 0 ? 8 : 'auto', fontFamily: T.mono, fontWeight: 700, fontSize: 13, color: T.ac2 }}>{money(componentCost(comp))}</span>
        <span style={{ color: T.tx3, fontSize: 11 }}>{open ? '▲' : '▼'}</span>
      </div>}

      {(open || bare) && (
        <div style={bare ? undefined : { borderTop: `1px solid ${T.bd}`, padding: '10px 14px 12px' }}>
          {fresh && (library.templates?.length ?? 0) > 0 && (
            <div className="cost-chips" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 }} data-fx={`cost-tpl-${idx}`}>
              {named ? (
                <button onClick={() => applyTemplate(named)} className="cost-chip" style={chip(true)}>
                  + Add the {named.subs.length} line{named.subs.length === 1 ? '' : 's'} {named.source === 'common' ? `common to your ${named.sheets} ${named.name} sheets` : `from ${named.sku}`}
                </button>
              ) : (<>
                <span style={{ fontSize: 10, color: T.tx3, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Start from</span>
                {library.templates!.slice(0, 8).map(t => (
                  <button key={t.name} onClick={() => applyTemplate(t)} className="cost-chip" title={t.source === 'common' ? `${t.subs.length} lines common to ${t.sheets} sheets` : `${t.subs.length} lines from ${t.sku}`} style={chip(false)}>{t.name}</button>
                ))}
              </>)}
            </div>
          )}
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 6 }}>
            <SuggestInput value={comp.name} onChange={v => onChange({ ...comp, name: v })} options={library.mains}
              inputProps={{ autoFocus: bare && !comp.name.trim(), enterKeyHint: 'done' }}
              placeholder="Main component — e.g. Fabric *" style={{ ...S.fInput, flex: 1, minWidth: 0, ...(!comp.name.trim() && (flagged || !fresh) ? { border: BAD } : {}) }} />
            <button onClick={onRemove} className="cost-remove" style={{ ...S.btnDanger, ...S.btnSm, minHeight: 36 }}>Remove</button>
          </div>
          {/* Stitch rate (owner, 17 Dec 2026): optional; printed on the costing PDF and shown beside the prices of an embroidery job. */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
            <label htmlFor={`cost-stitch-${idx}`} style={{ ...S.fLabel, marginBottom: 0 }}>Stitch rate</label>
            <input id={`cost-stitch-${idx}`} value={comp.stitch_rate ?? ''} onChange={e => onChange({ ...comp, stitch_rate: e.target.value })} onKeyDown={e => numericKeyDown(e)}
              type="number" min="0" step="0.01" inputMode="decimal" placeholder="₹ — optional" style={{ ...S.fInput, width: 132, fontFamily: T.mono }} />
            <span style={{ fontSize: 10, color: T.tx3 }}>shown on the PDF and on embroidery jobs</span>
          </div>
          {stitch && <StitchRateHistory changes={stitch.changes} failed={stitch.failed} />}

          {comp.subs.map((s, i) => {
            const sel = selectedSupplier(s);
            const bad = subProblems(s);
            const touched = !isBlank(s) || flagged;
            const hasBad = touched && (bad.name || bad.qty || bad.unit || bad.supplier || bad.rate);
            const alt = cheaperAlt(s);
            return (
              <div key={i} data-fx={`cost-f-${idx}-${i}`} onClick={() => setLineFor(i)} role="button"
                style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 4px 10px 10px', borderTop: `1px solid ${T.bd}`, cursor: 'pointer', borderLeft: hasBad ? BAD : '3px solid transparent' }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 600, color: s.name.trim() ? T.tx : hasBad ? T.re : T.tx2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {s.name.trim() || (touched ? 'Tap to fill this line *' : 'Tap to add the first line')}
                  </div>
                  {s.kind && <div style={{ marginTop: 2 }}><KindTag sub={s} /></div>}
                  <div style={{ fontSize: 10, color: T.tx3, marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {sel?.name.trim() ? <>{sel.name}{sel.materialCode.trim() ? <> · <span style={{ fontFamily: T.mono, color: T.tx2 }}>{sel.materialCode}</span></> : null}</> : <span style={{ color: touched && bad.supplier ? T.re : T.tx3 }}>{touched ? 'no supplier' : 'material · qty · supplier · rate'}</span>}
                  </div>
                  {alt && <div style={{ fontSize: 9, color: T.yl, marginTop: 2 }}>▼ {alt.name} {money(alt.saving)} cheaper</div>}
                  {clashes?.get(`${idx}.${i}`) && <div style={{ fontSize: 10, color: T.yl, marginTop: 2, whiteSpace: 'normal', lineHeight: 1.35 }}>Different price: {clashes.get(`${idx}.${i}`)}</div>}
                </div>
                <div style={{ marginLeft: 'auto', textAlign: 'right', flexShrink: 0 }}>
                  <div style={{ fontSize: 10, color: T.tx2, fontFamily: T.mono }}>{num(s.qty) || 0} {s.unit || '?'} × {money(num(sel?.rate))}</div>
                  <div style={{ fontSize: 13, fontWeight: 700, fontFamily: T.mono, color: T.tx, marginTop: 2 }}>{money(subCost(s))}</div>
                </div>
                <span style={{ color: T.tx3, fontSize: 15, padding: '0 6px' }}>›</span>
              </div>
            );
          })}

          {copiedFrom && <div style={{ fontSize: 10, color: T.yl, padding: '6px 10px 2px' }}>lines added from {copiedFrom} · check quantities and rates</div>}
          <div style={{ borderTop: comp.subs.length ? `1px solid ${T.bd}` : 'none', paddingTop: comp.subs.length ? 4 : 0 }}>
            <SubChips presets={topSubs} comp={comp} onAdd={s => addLine(s)} disabled={!comp.name.trim()} />
            <button onClick={() => addLine()} className="cost-addline" style={{ ...S.btnGhost, ...S.btnSm, minHeight: 32, marginTop: 8, borderStyle: 'dashed' }}>+ Add line</button>
          </div>
        </div>
      )}

      {lineFor !== null && comp.subs[lineFor] && (
        <LineSheet key={lineFor} sub={comp.subs[lineFor]} compName={comp.name} library={library} clash={clashes?.get(`${idx}.${lineFor}`)}
          onChange={next => patchSub(lineFor, next)}
          onRemove={() => removeSub(lineFor)}
          onNext={() => { setLineFor(null); addLine(); }}
          onClose={() => setLineFor(null)} />
      )}
    </div>
  );
}
