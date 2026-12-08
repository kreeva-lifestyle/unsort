// The floor screens' building blocks, in the app's own look (theme tokens):
// the top bar with the crest, a person's name and kind; the page column; the
// big buttons (48 px, thumb-sized); pills, boxes, the photo tile, the lock
// note that stands where a remove button would be, and the size boxes.
import type { CSSProperties, ReactNode } from 'react';
import { T, S, alpha } from '../../../lib/theme';
import { numericKeyDown } from '../../../lib/numericInput';
import SkuThumb from '../../ui/SkuThumb';
import { useSkuThumb } from '../../../lib/skuThumbs';
import type { FloorKind } from '../../../types/flow';
import { KIND_LABEL, type Lang } from './floorWords';

export const KIND_COLOR: Record<FloorKind, string> = { tailor: T.ac2, cutting: T.yl, qc: T.gr, stock: T.gd };
export const FONT = "'Inter', 'Noto Sans Devanagari', -apple-system, sans-serif";
/** Headings: Sora for Latin, the loaded Devanagari face for Hindi (Sora has no Hindi letters). */
export const SORA = "'Sora', 'Noto Sans Devanagari', 'Inter', sans-serif";
export const mono: CSSProperties = { fontFamily: T.mono };
export const soft: CSSProperties = { fontSize: 12, lineHeight: 1.55, color: T.tx2 };

export const Pill = ({ color, children }: { color: string; children: ReactNode }) => (
  <span style={{ padding: '3px 9px', borderRadius: 6, background: alpha(color, 0.12), color, border: `1px solid ${alpha(color, 0.25)}`, fontSize: 12, fontWeight: 500, whiteSpace: 'nowrap' }}>{children}</span>
);

const OutIcon = () => (
  <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M10 5H6a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h4" /><path d="M15 8l4 4-4 4" /><path d="M19 12H10" /></svg>
);
/** The 56 px top bar: crest, "Flow", who is signed in, and the way out. */
export function Bar({ name, kind, lang, onOut, outLabel }: { name?: string; kind?: FloorKind; lang: Lang; onOut?: () => void; outLabel?: string }) {
  return (
    <div style={{ height: 56, boxSizing: 'border-box', padding: '0 10px 0 16px', background: T.s, borderBottom: `1px solid ${T.bd}`, display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
      <img src="/crest.webp" alt="" width={28} height={28} style={{ width: 28, height: 28, borderRadius: '50%', flexShrink: 0 }} />
      <span style={{ fontFamily: SORA, fontSize: 17, fontWeight: 700, letterSpacing: '-0.2px' }}>Flow</span>
      <span style={{ flexGrow: 1 }} />
      {name && <span style={{ fontSize: 14, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 }}>{name}</span>}
      {kind && <Pill color={KIND_COLOR[kind]}>{KIND_LABEL[kind][lang]}</Pill>}
      {onOut && <button type="button" onClick={onOut} aria-label={outLabel ?? (lang === 'hi' ? 'साइन आउट' : 'Sign out')}
        style={{ width: 44, height: 44, borderRadius: 10, border: `1px solid ${T.bd2}`, background: 'none', color: T.tx2, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, cursor: 'pointer' }}><OutIcon /></button>}
    </div>
  );
}

/** The scrolling column under the bar. The scroller and the column are two boxes on purpose: as one flex box, a long
 *  screen squeezed its lists (a box that hides its overflow may shrink to nothing) instead of scrolling. The column
 *  is at least as tall as the screen, so a button pushed down with margin-top:auto sits at the bottom. */
export const Page = ({ children, gap = 12, top = 12 }: { children: ReactNode; gap?: number; top?: number }) => (
  <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', WebkitOverflowScrolling: 'touch' }}>
    <div style={{ minHeight: '100%', boxSizing: 'border-box', padding: `${top}px 16px max(16px, env(safe-area-inset-bottom))`, display: 'flex', flexDirection: 'column', gap }}>{children}</div>
  </div>
);

export function Primary({ children, onClick, busy, off }: { children: ReactNode; onClick: () => void; busy?: boolean; off?: boolean }) {
  return <button type="button" onClick={onClick} disabled={busy || off}
    style={{ ...S.btnPrimary, height: 48, minHeight: 48, fontSize: 15, fontFamily: 'inherit', width: '100%', flexShrink: 0, pointerEvents: busy || off ? 'none' : 'auto', opacity: busy || off ? 0.5 : 1 }}>{children}</button>;
}
export function Ghost({ children, onClick, wide, style }: { children: ReactNode; onClick: () => void; wide?: boolean; style?: CSSProperties }) {
  return <button type="button" onClick={onClick} style={{ ...S.btnGhost, minHeight: 44, fontSize: 14, fontFamily: 'inherit', flexShrink: 0, ...(wide ? { width: '100%' } : {}), ...style }}>{children}</button>;
}

/** "← back", the screen's title and a line under it. */
export function Head({ onBack, title, sub, lang, right, photo }: { onBack: () => void; title: string; sub?: ReactNode; lang: Lang; right?: ReactNode; photo?: ReactNode }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      <Ghost onClick={onBack}>{lang === 'hi' ? '← वापस' : '← Back'}</Ghost>
      {photo}
      <div style={{ minWidth: 0, flexGrow: 1 }}>
        <h1 style={{ margin: 0, fontFamily: SORA, fontSize: 16, fontWeight: 700, lineHeight: 1.4 }}>{title}</h1>
        {sub && <div style={{ fontSize: 12, color: T.tx2 }}>{sub}</div>}
      </div>
      {right}
    </div>
  );
}

/** The design's photo, portrait; tap to see it large. A quiet tile with a hanger when there is none (no words: the
 *  screens around it are in Hindi or English). */
export function Tile({ sku, w = 60, h = 76 }: { sku: string | null; w?: number; h?: number }) {
  const thumb = useSkuThumb(sku);
  return (
    <div style={{ width: w, height: h, borderRadius: 8, overflow: 'hidden', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: T.s2, border: `1px solid ${T.bd}`, color: T.tx3 }}>
      {sku && thumb ? <SkuThumb sku={sku} size={Math.max(w, h)} radius={0} zoom />
        : thumb === undefined && sku ? null
        : <svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M12 8.5a2 2 0 1 0-2-2" /><path d="M12 8.5v2l8.2 5.6a1 1 0 0 1-.6 1.9H4.4a1 1 0 0 1-.6-1.9L12 10.5" /></svg>}
    </div>
  );
}
/** "F-12 DRS230" — the pipeline's number small and grey, the design code beside it. */
export const Code = ({ n, sku }: { n: number; sku: string }) => (
  <span><span style={{ ...mono, fontSize: 11, color: T.tx3 }}>F-{n}</span> {sku}</span>
);

export const Card = ({ children, style }: { children: ReactNode; style?: CSSProperties }) => (
  <div style={{ padding: 12, borderRadius: T.rLg, background: T.glass1, border: `1px solid ${T.bd}`, ...style }}>{children}</div>
);
const TONE = { ok: T.gr, err: T.re, warn: T.yl } as const;
/** The app's green / red / yellow message box; `plain` is the quiet grey one. */
export function Box({ tone, children }: { tone: 'ok' | 'err' | 'warn' | 'plain'; children: ReactNode }) {
  const c = tone === 'plain' ? null : TONE[tone];
  return <div role={tone === 'err' ? 'alert' : undefined} style={{ background: c ? alpha(c, 0.08) : T.glass1, border: `1px solid ${c ? alpha(c, 0.2) : T.bd}`, borderRadius: 6, padding: '9px 10px', fontSize: 13, lineHeight: 1.6, color: c ?? T.tx2 }}>{children}</div>;
}
/** Where a remove button would be: nothing can be removed here, tell admin (owner, 8 Dec 2026). */
export const LockNote = ({ lead, rest }: { lead: string; rest: string }) => (
  <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, ...soft }}>
    <span style={{ flexShrink: 0, display: 'flex', paddingTop: 1, color: T.tx3 }}>
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
    </span>
    <span><b style={{ fontWeight: 600, color: T.tx }}>{lead}</b> {rest}</span>
  </div>
);
export const Label = ({ children, lang, htmlFor }: { children: ReactNode; lang: Lang; htmlFor?: string }) => (
  <label htmlFor={htmlFor} style={lang === 'hi' ? { fontSize: 12, fontWeight: 600, color: T.tx2 } : { ...S.fLabel, marginBottom: 0 }}>{children}</label>
);
export const field: CSSProperties = { height: 44, width: '100%', minWidth: 0, boxSizing: 'border-box', borderRadius: 8, border: `1px solid ${T.bd}`, background: T.glass2, color: T.tx, fontFamily: 'inherit', fontSize: 16, padding: '8px 12px', outline: 'none' };
/** A date box: the app's date recipe (it carries the iPhone fixes) at the floor's 44 px. */
export const dateField: CSSProperties = { ...S.fDate, ...field };
/** A tap-to-choose chip, 44 px tall. */
export const chip = (on: boolean, off = false): CSSProperties => ({
  minHeight: 44, padding: '6px 14px', borderRadius: 999, fontSize: 14, fontFamily: 'inherit', cursor: off ? 'default' : 'pointer',
  border: `1px solid ${off ? T.bd : on ? T.ac : alpha(T.ac, 0.15)}`, background: off ? T.glass1 : on ? T.ac3 : alpha(T.ac, 0.06),
  color: off ? T.tx3 : T.ac2, fontWeight: on ? 600 : 500,
});

/** One quantity box for each size. A size with nothing left shows its number, read only. */
export interface SizeBox { key: string; label: string; hint: string; fixed?: number; good?: boolean }
export function SizeBoxes({ boxes, value, onChange, onEnter }: { boxes: SizeBox[]; value: Record<string, string>; onChange: (key: string, v: string) => void; onEnter?: () => void }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: `repeat(${Math.min(4, Math.max(1, boxes.length))}, minmax(0, 1fr))`, gap: 6 }}>
      {boxes.map(b => (
        <label key={b.key} style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
          <span style={{ fontSize: 12, color: T.tx2, textAlign: 'center', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{b.label}</span>
          {b.fixed != null
            ? <span style={{ ...field, ...mono, background: T.glass1, color: T.tx3, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0 }}>{b.fixed}</span>
            : <input inputMode="numeric" value={value[b.key] ?? ''} placeholder="0" onKeyDown={e => { numericKeyDown(e); if (e.key === 'Enter') onEnter?.(); }}
                onChange={e => onChange(b.key, e.target.value.replace(/\D/g, '').slice(0, 6))}
                style={{ ...field, ...mono, textAlign: 'center', padding: '8px 4px', borderColor: value[b.key] ? T.ac : T.bd }} />}
          <span style={{ fontSize: 11, color: b.good ? T.gr : T.tx2, textAlign: 'center', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{b.hint || ' '}</span>
        </label>
      ))}
    </div>
  );
}
