// Pieces the tailor's, cutting master's and QC's screens share: the small
// section label, the dot + word status, the number tile, the table by size,
// the job card with the design's photo, and "पहले का काम" (what the job
// waits for — "Starts when" on the pipeline screen).
import type { ReactNode } from 'react';
import { T, alpha } from '../../../lib/theme';
import type { FlowStepStatus } from '../../../types/flow';
import type { FloorPipe } from './floorApi';
import type { SizeRow, Wait } from './floorModel';
import { STATUS_HI, dueLine, num, piece, type Lang } from './floorWords';
import { Card, Code, Pill, Tile, mono, SORA } from './floorUi';

export const STATUS_COLOR: Record<FlowStepStatus, string> = { planned: T.tx3, active: T.ac2, done: T.gr, blocked: T.re };

export const Sect = ({ children, right }: { children: ReactNode; right?: ReactNode }) => (
  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
    <span style={{ fontSize: 12, fontWeight: 600, color: T.tx2 }}>{children}</span>{right}
  </div>
);
export const Dot = ({ color, children }: { color: string; children: ReactNode }) => (
  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color, whiteSpace: 'nowrap' }}>
    <span style={{ width: 8, height: 8, borderRadius: 4, background: color, flexShrink: 0 }} />{children}
  </span>
);
export const Stat = ({ label, value, sub, color }: { label: string; value: ReactNode; sub?: string; color: string }) => (
  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '7px 4px', borderRadius: 10, background: alpha(color, 0.06), border: `1px solid ${alpha(color, 0.18)}`, color, minWidth: 0 }}>
    <span style={{ fontSize: 12, fontWeight: 600, textAlign: 'center' }}>{label}</span>
    <span style={{ fontFamily: SORA, fontSize: 20, fontWeight: 800, lineHeight: 1.3 }}>{value}</span>
    {sub && <span style={{ fontSize: 11 }}>{sub}</span>}
  </div>
);
export const Stats = ({ children, cols = 3 }: { children: ReactNode; cols?: number }) => (
  <div style={{ display: 'grid', gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap: 8 }}>{children}</div>
);

/** Size | planned | done | left — "पूरा" in green where nothing is left. A row may carry its own name (a piece, on the
 *  cutting master's screen) and its own words for what is left ("L 12"). */
export function SizeTable({ rows, heads, doneWord }: { rows: (SizeRow & { name?: string; leftText?: string })[]; heads: [string, string, string, string]; doneWord: string }) {
  // Rows by piece carry what is left as sizes ("M 10 · L 10"): that column gets the room, and breaks only between sizes.
  const line = { display: 'grid', gridTemplateColumns: rows.some(x => x.leftText) ? 'minmax(0, 1.1fr) minmax(0, 0.75fr) minmax(0, 0.75fr) minmax(0, 1.6fr)' : 'repeat(4, minmax(0, 1fr))', columnGap: 6, padding: '7px 12px', alignItems: 'baseline' } as const;
  const r = { textAlign: 'right' } as const;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', borderRadius: 8, border: `1px solid ${T.bd}`, overflow: 'hidden', flexShrink: 0 }}>
      <div style={{ ...line, background: 'oklch(1 0 0 / 0.015)', fontSize: 12, fontWeight: 600, color: T.tx2 }}><span>{heads[0]}</span><span style={r}>{heads[1]}</span><span style={r}>{heads[2]}</span><span style={r}>{heads[3]}</span></div>
      {rows.map(x => (
        <div key={x.name ?? x.size} style={{ ...line, ...mono, fontSize: 13, color: T.tx2, borderTop: `1px solid ${T.bd}` }}>
          <span style={{ color: T.tx, fontWeight: 600, ...(x.name ? { fontFamily: 'inherit', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } : {}) }}>{x.name ?? (x.size || '—')}</span>
          <span style={r}>{x.planned == null ? '—' : num(x.planned)}</span>
          <span style={r}>{num(x.done)}</span>
          {x.planned != null && x.left === 0
            ? <span style={{ ...r, color: T.gr, fontFamily: 'inherit' }}>{doneWord}</span>
            : <span style={{ ...r, color: T.tx, fontWeight: 600 }}>{x.planned == null ? '—' : x.leftText || num(x.left)}</span>}
        </div>
      ))}
    </div>
  );
}

/** "30 पीस · S 6 · M 12 · L 12" — how many sets, and the size plan as admin wrote it. */
export const setLine = (v: { pipe: Pick<FloorPipe, 'pieces' | 'sizes'>; step: { qty_planned: number | null } }, sizes = true): string => {
  const n = v.pipe.pieces ?? v.step.qty_planned;
  return [n != null ? `${num(Number(n))} पीस` : '', sizes ? v.pipe.sizes || '' : ''].filter(Boolean).join(' · ');
};
/** The design's photo, its number and code, a line under it, and when it is due. */
export function JobCard({ pipe, line, due, today, lang, strong, extra }: { pipe: FloorPipe; line: ReactNode; due: string | null; today: string; lang: Lang; strong?: boolean; extra?: ReactNode }) {
  const d = dueLine(due, today, lang);
  return (
    <div style={{ display: 'flex', gap: 12, padding: 12, borderRadius: 10, background: strong ? alpha(T.ac, 0.06) : T.glass1, border: `1px solid ${strong ? alpha(T.ac, 0.33) : T.bd}` }}>
      <Tile sku={pipe.sku} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0, justifyContent: 'center' }}>
        <div style={{ fontFamily: SORA, fontSize: 20, fontWeight: 700, lineHeight: 1.15, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          <span style={{ ...mono, fontSize: 12, fontWeight: 400, color: T.tx3, marginRight: 6 }}>F-{pipe.flow_number}</span>{pipe.sku || pipe.title}
        </div>
        <span style={{ fontSize: 15, fontWeight: 600 }}>{line}</span>
        {d.text && <span style={{ fontSize: 13, color: d.late ? T.re : T.tx2 }}>{d.text}</span>}
        {extra}
      </div>
    </div>
  );
}

const fabric = (title: string) => !/lace|trim|material|button|thread|zip/i.test(title);
/** One thing a job waits for, in Hindi: "कटिंग · लहंगा 30 में से 30 कट गए", "कपड़ा आ गया". */
export function waitText(w: Wait): string {
  if (w.kind === 'cutting') {
    const what = w.component ? `${piece(w.component, 'hi')} ` : '';
    return w.planned != null ? `कटिंग · ${what}${num(w.planned)} में से ${num(w.done)} कट गए` : `कटिंग · ${what}${num(w.done)} कट गए`;
  }
  if (w.kind === 'po') {
    const thing = fabric(w.title) ? 'कपड़ा' : 'सामान';
    return w.status === 'done' ? `${thing} आ गया` : w.status === 'active' ? `${thing} थोड़ा आया है` : w.status === 'blocked' ? `${thing} अटका है` : `${thing} आना बाकी है`;
  }
  const kind = { jobwork: 'जॉब वर्क', stitching: 'सिलाई', qc: 'QC जाँच', packing: 'पैकिंग', stock: 'तैयार माल', other: '' }[w.kind] ?? '';
  return [kind, w.title].filter(Boolean).join(' · ') || 'पहले का काम';
}
/** "पहले का काम": each step the job waits for, with तैयार / चालू / शुरू नहीं हुआ / अटका. Nothing when it waits for nothing. */
export function Waits({ waits }: { waits: Wait[] }) {
  if (!waits.length) return null;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
      <Sect>पहले का काम</Sect>
      {waits.map((w, i) => (
        <div key={i} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 13, padding: '3px 0 6px', borderBottom: `1px solid ${T.bd}` }}>
          <span>{waitText(w)}</span>
          <span style={{ color: STATUS_COLOR[w.status], whiteSpace: 'nowrap' }}>{w.status === 'done' ? 'तैयार' : STATUS_HI[w.status]}</span>
        </div>
      ))}
    </div>
  );
}
export const Note = ({ text, label = 'नोट' }: { text: string | null; label?: string }) => !text?.trim() ? null : (
  <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}><Sect>{label}</Sect><span style={{ fontSize: 13, lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>{text.trim()}</span></div>
);
/** A list in one bordered box, a thin line between rows. */
export const Rows = ({ children }: { children: ReactNode }) => (
  <div style={{ border: `1px solid ${T.bd}`, borderRadius: 8, overflow: 'hidden', display: 'flex', flexDirection: 'column', flexShrink: 0 }}>{children}</div>
);
export const Row = ({ top, bottom, right, first }: { top: ReactNode; bottom?: ReactNode; right?: ReactNode; first: boolean }) => (
  <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 12px', borderTop: first ? undefined : `1px solid ${T.bd}` }}>
    <span style={{ display: 'flex', flexDirection: 'column', gap: 2, flexGrow: 1, minWidth: 0 }}>
      <span style={{ fontSize: 14 }}>{top}</span>{bottom && <span style={{ fontSize: 12, color: T.tx2 }}>{bottom}</span>}
    </span>{right}
  </div>
);

/** The green tick and "सेव हो गया" at the top of a saved screen. */
export const SavedTop = ({ title, sub }: { title: string; sub?: string }) => (
  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, padding: '16px 0 6px' }}>
    <span style={{ width: 64, height: 64, borderRadius: 32, background: alpha(T.gr, 0.12), border: `1px solid ${alpha(T.gr, 0.25)}`, color: T.gr, display: 'flex', alignItems: 'center', justifyContent: 'center', boxSizing: 'border-box' }}>
      <svg aria-hidden="true" width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
    </span>
    <h1 style={{ margin: 0, fontFamily: SORA, fontSize: 22, fontWeight: 700, lineHeight: 1.4, textAlign: 'center' }}>{title}</h1>
    {sub && <span style={{ fontSize: 13, color: T.tx2 }}>{sub}</span>}
  </div>
);
/** What was just saved: the design's photo, which kind of entry, the count, and when and by whom. */
export const EntryCard = ({ pipe, pill, color, big, small, tail }: { pipe: FloorPipe; pill: string; color: string; big: ReactNode; small: ReactNode; tail?: string }) => (
  <Card style={{ display: 'flex', gap: 12 }}>
    <Tile sku={pipe.sku} />
    <div style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0, justifyContent: 'center' }}>
      <span style={{ alignSelf: 'flex-start', display: 'flex' }}><Pill color={color}>{pill}</Pill></span>
      <span style={{ fontSize: 18, fontWeight: 700, lineHeight: 1.35 }}>{big}</span>
      <span style={{ fontSize: 13, color: T.tx2 }}><Code n={pipe.flow_number} sku={pipe.sku || pipe.title} />{tail}</span>
      <span style={{ fontSize: 12, color: T.tx2 }}>{small}</span>
    </div>
  </Card>
);
