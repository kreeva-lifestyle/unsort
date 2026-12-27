// DailyOffice — shared theme tokens (T), style recipes (S) and the Icon
// component. Single source of truth for every colour, radius, font and
// control recipe in the app; pages import `{ T, S, Icon }` from here and
// style inline. Responsive overrides that inline styles cannot express
// (media queries, pseudo-classes, animations) live in src/index.css.

import React from 'react';

// ─── OKLCH tint helper ──────────────────────────────────────────────────
// Generates alpha-transparent tints from oklch base values.
export const oklchTint = (l: number, c: number, h: number, a: number) => `oklch(${l} ${c} ${h} / ${a})`;

// Alpha for ANY color string — tokens (oklch) or literal hex. Appending a
// hex suffix to an oklch token (`T.ac + '44'`) yields invalid CSS and the
// browser silently drops the whole declaration (no border, no fill), so any
// runtime-picked color must go through this instead.
export const alpha = (color: string, a: number): string => {
  const m = color.match(/^oklch\(\s*([^/)]+?)\s*(?:\/\s*[^)]+)?\)$/);
  if (m) return `oklch(${m[1]} / ${a})`;
  if (/^#[0-9a-f]{6}$/i.test(color)) return color + Math.round(a * 255).toString(16).padStart(2, '0');
  return color;
};

// ─── Design tokens (OKLCH color space) ──────────────────────────────────
export const T = {
  // Surfaces (perceptually uniform dark scale, hue 265 = deep blue)
  bg:  'oklch(0.08 0.02 265)',
  s:   'oklch(0.12 0.02 265)',
  s2:  'oklch(0.15 0.02 265)',
  s3:  'oklch(0.18 0.02 265)',
  glass1: 'oklch(1 0 0 / 0.02)',
  glass2: 'oklch(1 0 0 / 0.04)',

  // Borders
  bd:  'oklch(1 0 0 / 0.05)',
  bd2: 'oklch(1 0 0 / 0.08)',

  // Text (consistent lightness steps)
  tx:  'oklch(0.93 0.01 250)',
  tx2: 'oklch(0.62 0.04 255)',
  tx3: 'oklch(0.53 0.04 255)',

  // Accent (indigo, hue ~265)
  ac:  'oklch(0.55 0.22 265)',
  ac2: 'oklch(0.65 0.18 270)',
  ac3: 'oklch(0.55 0.22 265 / 0.12)',

  // Semantic
  gr:  'oklch(0.72 0.19 145)',
  re:  'oklch(0.63 0.22 25)',
  yl:  'oklch(0.78 0.18 75)',
  bl:  'oklch(0.77 0.14 230)',
  or:  'oklch(0.75 0.18 50)',   // orange — a state between yellow and red (Indya "blocked")
  gd:  'oklch(0.80 0.08 85)',   // brand gold (the Minis dot, the AD crest)

  // Chart series, fixed order (categorical): blue, orange, aqua, then a
  // neutral grey for "Other". Checked with the dataviz palette validator
  // against the card surface — colour-blind separation and contrast pass
  // for these three together (27 Dec 2026). Keep the order: it is what
  // keeps neighbours apart for colour-blind readers.
  vz1: 'oklch(0.636 0.168 253.6)',
  vz2: 'oklch(0.661 0.177 43.7)',
  vz3: 'oklch(0.652 0.126 172.7)',
  vzOther: 'oklch(0.5 0 0)',

  // Alpha variants (use these instead of appending hex suffixes to oklch)
  ac87: oklchTint(0.55, 0.22, 265, 0.87),
  ac80: oklchTint(0.55, 0.22, 265, 0.80),
  ac55: oklchTint(0.55, 0.22, 265, 0.33),
  ac44: oklchTint(0.55, 0.22, 265, 0.27),
  ac33: oklchTint(0.55, 0.22, 265, 0.20),
  ac22: oklchTint(0.55, 0.22, 265, 0.13),
  ac2cc: oklchTint(0.65, 0.18, 270, 0.80),
  ac2_55: oklchTint(0.65, 0.18, 270, 0.33),
  grCC: oklchTint(0.72, 0.19, 145, 0.80),
  gr88: oklchTint(0.72, 0.19, 145, 0.53),
  gr80: oklchTint(0.72, 0.19, 145, 0.50),
  gr66: oklchTint(0.72, 0.19, 145, 0.40),
  gr44: oklchTint(0.72, 0.19, 145, 0.27),
  gr33: oklchTint(0.72, 0.19, 145, 0.20),
  gr22: oklchTint(0.72, 0.19, 145, 0.13),
  gr15: oklchTint(0.72, 0.19, 145, 0.08),
  reCC: oklchTint(0.63, 0.22, 25, 0.80),
  reAA: oklchTint(0.63, 0.22, 25, 0.67),
  re44: oklchTint(0.63, 0.22, 25, 0.27),
  ylCC: oklchTint(0.78, 0.18, 75, 0.80),
  yl88: oklchTint(0.78, 0.18, 75, 0.53),
  yl22: oklchTint(0.78, 0.18, 75, 0.13),
  bl30: oklchTint(0.77, 0.14, 230, 0.19),

  // Radii
  r:   8,
  rXs: 4,
  rSm: 6,
  rMd: 8,
  rLg: 10,
  rXl: 14,

  // Type families
  mono: "'JetBrains Mono', monospace",
  sans: "'Inter', -apple-system, sans-serif",
  sora: "'Sora', 'Inter', sans-serif",

  // Motion
  transition: 'all 180ms cubic-bezier(0.4, 0, 0.2, 1)',
} as const;

// ─── Shared style recipes (from App.tsx `const S`) ──────────────────────
export const S = {
  fLabel: {
    display: 'block', fontSize: 11, fontWeight: 600, color: T.tx3,
    marginBottom: 5, letterSpacing: '0.06em',
    textTransform: 'uppercase' as const,
  } as React.CSSProperties,

  fInput: {
    width: '100%', background: T.glass2,
    border: `1px solid ${T.bd}`, borderRadius: 8, color: T.tx,
    fontFamily: T.sans, fontSize: 13, padding: '8px 12px', height: 36,
    outline: 'none', transition: T.transition,
    boxSizing: 'border-box' as const,
  } as React.CSSProperties,

  fSearch: {
    width: '100%', background: T.glass2,
    border: `1px solid ${T.bd}`, borderRadius: 8, color: T.tx,
    fontFamily: T.sans, fontSize: 12, padding: '8px 12px 8px 34px',
    outline: 'none', transition: T.transition,
    boxSizing: 'border-box' as const, height: 36,
  } as React.CSSProperties,

  btnPrimary: {
    padding: '8px 14px', borderRadius: 8, border: 'none', cursor: 'pointer',
    fontSize: 12, fontWeight: 600, fontFamily: T.sans,
    background: `linear-gradient(135deg, ${oklchTint(0.55, 0.22, 265, 0.87)}, ${oklchTint(0.65, 0.18, 270, 0.80)})`,
    color: '#fff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5,
    boxShadow: `0 2px 10px ${oklchTint(0.55, 0.22, 265, 0.25)}`,
    transition: T.transition,
    whiteSpace: 'nowrap' as const,
    letterSpacing: '0.02em',
  } as React.CSSProperties,

  btnGhost: {
    padding: '8px 14px', borderRadius: 8,
    border: `1px solid ${oklchTint(0.55, 0.22, 265, 0.15)}`,
    cursor: 'pointer', fontSize: 12, fontWeight: 500, fontFamily: T.sans,
    background: oklchTint(0.55, 0.22, 265, 0.06), color: T.ac2,
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5,
    transition: T.transition,
    whiteSpace: 'nowrap' as const,
  } as React.CSSProperties,

  btnDanger: {
    padding: '8px 14px', borderRadius: 8,
    border: `1px solid ${oklchTint(0.63, 0.22, 25, 0.20)}`,
    cursor: 'pointer', fontSize: 12, fontWeight: 500, fontFamily: T.sans,
    background: oklchTint(0.63, 0.22, 25, 0.08), color: T.re,
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5,
    transition: T.transition,
    whiteSpace: 'nowrap' as const,
  } as React.CSSProperties,

  btnDangerSolid: {
    padding: '8px 14px', borderRadius: 8, border: 'none', cursor: 'pointer',
    fontSize: 12, fontWeight: 600, fontFamily: T.sans,
    background: `linear-gradient(135deg, ${oklchTint(0.50, 0.22, 25, 0.85)}, ${oklchTint(0.58, 0.20, 25, 0.75)})`,
    color: '#fff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5,
    boxShadow: `0 2px 10px ${oklchTint(0.50, 0.22, 25, 0.25)}`,
    transition: T.transition,
    whiteSpace: 'nowrap' as const,
    letterSpacing: '0.02em',
  } as React.CSSProperties,

  btnSuccess: {
    padding: '8px 14px', borderRadius: 8,
    border: `1px solid ${oklchTint(0.72, 0.19, 145, 0.20)}`,
    cursor: 'pointer', fontSize: 12, fontWeight: 500, fontFamily: T.sans,
    background: oklchTint(0.72, 0.19, 145, 0.08), color: T.gr,
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5,
    transition: T.transition, whiteSpace: 'nowrap' as const,
  } as React.CSSProperties,

  btnSuccessSolid: {
    padding: '8px 14px', borderRadius: 8, border: 'none', cursor: 'pointer',
    fontSize: 12, fontWeight: 600, fontFamily: T.sans,
    background: `linear-gradient(135deg, ${oklchTint(0.52, 0.17, 150, 0.90)}, ${oklchTint(0.62, 0.15, 155, 0.80)})`,
    color: '#fff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5,
    boxShadow: `0 2px 10px ${oklchTint(0.52, 0.17, 150, 0.25)}`,
    transition: T.transition, whiteSpace: 'nowrap' as const, letterSpacing: '0.02em',
  } as React.CSSProperties,

  btnWarn: {
    padding: '8px 14px', borderRadius: 8,
    border: `1px solid ${oklchTint(0.78, 0.18, 75, 0.20)}`,
    cursor: 'pointer', fontSize: 12, fontWeight: 500, fontFamily: T.sans,
    background: oklchTint(0.78, 0.18, 75, 0.08), color: T.yl,
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5,
    transition: T.transition, whiteSpace: 'nowrap' as const,
  } as React.CSSProperties,

  btnWarnSolid: {
    padding: '8px 14px', borderRadius: 8, border: 'none', cursor: 'pointer',
    fontSize: 12, fontWeight: 600, fontFamily: T.sans,
    background: `linear-gradient(135deg, ${oklchTint(0.58, 0.16, 80, 0.90)}, ${oklchTint(0.68, 0.14, 85, 0.80)})`,
    color: '#fff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5,
    boxShadow: `0 2px 10px ${oklchTint(0.58, 0.16, 80, 0.25)}`,
    transition: T.transition, whiteSpace: 'nowrap' as const, letterSpacing: '0.02em',
  } as React.CSSProperties,

  btnIcon: {
    width: 36, height: 36, borderRadius: 8, border: `1px solid ${T.bd2}`,
    background: T.glass2, color: T.tx3, cursor: 'pointer', padding: 0,
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
    transition: T.transition, flexShrink: 0,
  } as React.CSSProperties,

  btnSm: { padding: '4px 10px', fontSize: 10, borderRadius: 5 } as React.CSSProperties,
  btnLg: { padding: '10px 18px', fontSize: 13, height: 40 } as React.CSSProperties,

  // Date/time input recipe. Includes the iOS-WebKit normalization (appearance
  // none + min/max-width) so a bare `S.fDate` never overflows or renders the
  // grey segmented native control. `width` is intentionally NOT set — call
  // sites choose full-width vs. compact inline; the global CSS in index.css
  // guarantees no overflow either way.
  fDate: {
    minWidth: 0, maxWidth: '100%',
    background: T.glass2, border: `1px solid ${T.bd}`,
    borderRadius: 8, color: T.tx, fontFamily: T.sans, fontSize: 13, padding: '8px 12px',
    outline: 'none', height: 36, boxSizing: 'border-box' as const,
    WebkitAppearance: 'none' as const, appearance: 'none' as const,
  } as React.CSSProperties,

  modalOverlay: {
    position: 'fixed' as const, inset: 0, background: 'oklch(0 0 0 / 0.80)',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    zIndex: 200, backdropFilter: 'blur(12px)',
    WebkitBackdropFilter: 'blur(12px)', padding: 16,
  } as React.CSSProperties,

  modalBox: {
    background: 'oklch(0.12 0.02 265 / 0.96)',
    backdropFilter: 'blur(32px)', WebkitBackdropFilter: 'blur(32px)',
    border: `1px solid ${T.bd2}`, borderRadius: 14,
    width: 480, maxWidth: 'calc(100vw - 32px)', maxHeight: '90vh',
    overflowY: 'auto' as const,
    boxShadow: '0 24px 80px oklch(0 0 0 / 0.65)', padding: 0,
  } as React.CSSProperties,

  modalHead: {
    padding: '16px 18px', borderBottom: `1px solid ${T.bd}`,
    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
  } as React.CSSProperties,

  modalTitle: {
    fontFamily: T.sora, fontSize: 14, fontWeight: 700, color: T.tx, margin: 0,
  } as React.CSSProperties,

  errorBox: {
    background: oklchTint(0.63, 0.22, 25, 0.08), border: `1px solid ${oklchTint(0.63, 0.22, 25, 0.2)}`,
    borderRadius: 6, padding: '8px 10px', fontSize: 11, color: T.re,
  } as React.CSSProperties,

  successBox: {
    background: oklchTint(0.72, 0.19, 145, 0.08), border: `1px solid ${oklchTint(0.72, 0.19, 145, 0.2)}`,
    borderRadius: 6, padding: '8px 10px', fontSize: 11, color: T.gr,
  } as React.CSSProperties,

  warningBox: {
    background: oklchTint(0.78, 0.18, 75, 0.08), border: `1px solid ${oklchTint(0.78, 0.18, 75, 0.2)}`,
    borderRadius: 6, padding: '8px 10px', fontSize: 11, color: T.yl,
  } as React.CSSProperties,

  thStyle: {
    fontSize: 10, color: T.tx3, padding: '11px 14px',
    textAlign: 'left' as const, fontWeight: 600,
    borderBottom: `1px solid ${T.bd}`,
    background: 'oklch(1 0 0 / 0.015)',
    textTransform: 'uppercase' as const, letterSpacing: '0.1em',
    whiteSpace: 'nowrap' as const,
  } as React.CSSProperties,

  tdStyle: {
    padding: '11px 14px', fontSize: 13,
    borderBottom: `1px solid ${T.bd}`, color: T.tx2,
  } as React.CSSProperties,

  // ─── Containers ───────────────────────────────────────────
  card: {
    background: T.glass1, border: `1px solid ${T.bd}`,
    borderRadius: T.rLg, padding: 16,
  } as React.CSSProperties,

  tableWrap: {
    overflowX: 'auto' as const, WebkitOverflowScrolling: 'touch' as any,
    borderRadius: T.r, border: `1px solid ${T.bd}`,
  } as React.CSSProperties,

  // ─── Layout ───────────────────────────────────────────────
  flexCenter: {
    display: 'flex', alignItems: 'center',
  } as React.CSSProperties,

  flexBetween: {
    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
  } as React.CSSProperties,

  flexWrap: {
    display: 'flex', flexWrap: 'wrap' as const, gap: 8,
  } as React.CSSProperties,

  // ─── Typography ───────────────────────────────────────────
  sectionTitle: {
    fontSize: 14, fontWeight: 700, fontFamily: T.sora, color: T.tx,
  } as React.CSSProperties,

  badge: {
    padding: '2px 8px', borderRadius: 4, fontSize: 9, fontWeight: 600,
    display: 'inline-flex', alignItems: 'center',
  } as React.CSSProperties,

  // ─── Form ─────────────────────────────────────────────────
  formField: {
    marginBottom: 10,
  } as React.CSSProperties,

  // Modal × — a real 40×40 tap target (the glyph alone was ~18px on phones).
  // Negative margin keeps the glyph optically where the 18px span used to sit.
  modalClose: {
    cursor: 'pointer', color: T.tx3, fontSize: 20, lineHeight: 1,
    width: 40, height: 40, margin: '-10px -12px -10px 0', flexShrink: 0,
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
    background: 'none', border: 'none', borderRadius: 8, padding: 0,
  } as React.CSSProperties,

  // ─── Empty state ──────────────────────────────────────────
  emptyState: {
    padding: 30, textAlign: 'center' as const, color: T.tx3, fontSize: 12,
  } as React.CSSProperties,
};

export const CHALLAN_STATUS_COLORS: Record<string, { bg: string; color: string }> = {
  paid: { bg: oklchTint(0.72, 0.19, 145, 0.10), color: T.gr },
  unpaid: { bg: oklchTint(0.63, 0.22, 25, 0.10), color: T.re },
  partial: { bg: oklchTint(0.78, 0.18, 75, 0.10), color: T.yl },
  voided: { bg: 'oklch(1 0 0 / 0.10)', color: T.tx3 },
};

// Purchase Order lifecycle colours — draft→grey, approved→indigo, sent→blue,
// partially_received→amber, completed→green, closed→slate, cancelled→red.
// Closed (the balance was written off) is neither a success nor a failure,
// so it reads neutral — never green, never red.
// Motion Lab 06 pills: the light tint of each stage colour on a 12% wash.
export const PO_STATUS_COLORS: Record<string, { bg: string; color: string }> = {
  draft: { bg: T.glass2, color: T.tx2 },
  approved: { bg: T.ac3, color: T.ac2 },
  sent: { bg: oklchTint(0.77, 0.14, 230, 0.12), color: 'oklch(0.83 0.10 230)' },
  partially_received: { bg: oklchTint(0.78, 0.18, 75, 0.12), color: 'oklch(0.88 0.14 85)' },
  completed: { bg: oklchTint(0.72, 0.19, 145, 0.12), color: 'oklch(0.82 0.16 145)' },
  closed: { bg: oklchTint(0.70, 0.04, 250, 0.12), color: 'oklch(0.70 0.04 250)' },
  cancelled: { bg: oklchTint(0.63, 0.22, 25, 0.12), color: 'oklch(0.78 0.12 20)' },
};

// ─── Pill (status / aging / attention chip) ─────────────────────────────
// Reusable chip used in dashboard alerts, status badges, ledger aging.
// Existing inline status badges keep working — Pill is opt-in for new code.
type PillTone = 'neutral' | 'gr' | 'yl' | 're' | 'bl' | 'ac';
const PILL_TONES: Record<PillTone, { bg: string; fg: string; bd: string }> = {
  neutral: { bg: T.glass2, fg: T.tx2, bd: T.bd },
  gr:      { bg: oklchTint(0.72, 0.19, 145, 0.10), fg: 'oklch(0.82 0.16 145)', bd: oklchTint(0.72, 0.19, 145, 0.25) },
  yl:      { bg: oklchTint(0.78, 0.18, 75, 0.10),  fg: 'oklch(0.88 0.14 85)',  bd: oklchTint(0.78, 0.18, 75, 0.25) },
  re:      { bg: oklchTint(0.63, 0.22, 25, 0.10),  fg: 'oklch(0.78 0.12 20)',  bd: oklchTint(0.63, 0.22, 25, 0.25) },
  bl:      { bg: oklchTint(0.77, 0.14, 230, 0.10), fg: 'oklch(0.83 0.10 230)', bd: oklchTint(0.77, 0.14, 230, 0.25) },
  ac:      { bg: T.ac3,                              fg: T.ac2,                  bd: oklchTint(0.55, 0.22, 265, 0.25) },
};
export const Pill = ({ tone = 'neutral', dot, children, style }: { tone?: PillTone; dot?: boolean; children: React.ReactNode; style?: React.CSSProperties }) => {
  const t = PILL_TONES[tone];
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '3px 9px', borderRadius: 6, background: t.bg, color: t.fg, border: `1px solid ${t.bd}`, fontSize: 11, fontWeight: 500, fontFamily: T.sans, letterSpacing: '0.01em', whiteSpace: 'nowrap' as const, ...style }}>
      {dot && <span style={{ width: 6, height: 6, borderRadius: 3, background: t.fg, flexShrink: 0 }} />}
      {children}
    </span>
  );
};

// ─── Icon (from App.tsx) ────────────────────────────────────────────────
// 12 hand-rolled 24×24 stroke-1.8 icons. For anything not here,
// use Lucide at stroke-width 1.8.
const ICON_PATHS: Record<string, string> = {
  // U-turn arrow for return challans — the ↩ CHARACTER renders as an emoji
  // on iOS, so badges draw this stroke icon instead (owner's rule: no emoji).
  return:   'M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3',
  grid:     'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  box:      'M21 8l-9-5-9 5v8l9 5 9-5V8zM3 8l9 5M12 22V13M21 8l-9 5',
  tag:      'M20.59 13.41l-7.17 7.17a2 2 0 01-2.83 0L2 12V2h10l8.59 8.59a2 2 0 010 2.82zM7 7h.01',
  pin:      'M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 1118 0zM12 7a3 3 0 100 6 3 3 0 000-6z',
  file:     'M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8zM14 2v6h6M16 13H8M16 17H8M10 9H8',
  users:    'M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2M9 11a4 4 0 100-8 4 4 0 000 8zM23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75',
  search:   'M11 19a8 8 0 100-16 8 8 0 000 16zM21 21l-4.35-4.35',
  scan:     'M3 7V5a2 2 0 012-2h2M17 3h2a2 2 0 012 2v2M21 17v2a2 2 0 01-2 2h-2M7 21H5a2 2 0 01-2-2v-2M8 12h8',
  check:    'M20 6L9 17l-5-5',
  link:     'M10 13a5 5 0 007.54.54l3-3a5 5 0 00-7.07-7.07l-1.72 1.71M14 11a5 5 0 00-7.54-.54l-3 3a5 5 0 007.07 7.07l1.71-1.71',
  user:     'M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2M12 11a4 4 0 100-8 4 4 0 000 8z',
  settings: 'M12.22 2h-.44a2 2 0 00-2 2v.18a2 2 0 01-1 1.73l-.43.25a2 2 0 01-2 0l-.15-.08a2 2 0 00-2.73.73l-.22.38a2 2 0 00.73 2.73l.15.1a2 2 0 011 1.72v.51a2 2 0 01-1 1.74l-.15.09a2 2 0 00-.73 2.73l.22.38a2 2 0 002.73.73l.15-.08a2 2 0 012 0l.43.25a2 2 0 011 1.73V20a2 2 0 002 2h.44a2 2 0 002-2v-.18a2 2 0 011-1.73l.43-.25a2 2 0 012 0l.15.08a2 2 0 002.73-.73l.22-.39a2 2 0 00-.73-2.73l-.15-.08a2 2 0 01-1-1.74v-.5a2 2 0 011-1.74l.15-.09a2 2 0 00.73-2.73l-.22-.38a2 2 0 00-2.73-.73l-.15.08a2 2 0 01-2 0l-.43-.25a2 2 0 01-1-1.73V4a2 2 0 00-2-2zM12 15a3 3 0 100-6 3 3 0 000 6z',
  layers:   'M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5',
  flow:     'M6 3v12M18 9a3 3 0 100-6 3 3 0 000 6zM6 21a3 3 0 100-6 3 3 0 000 6zM18 9a9 9 0 01-9 9',
  sparkles: 'M12 3l1.9 5.7L20 11l-6.1 2.3L12 19l-1.9-5.7L4 11l6.1-2.3L12 3zM19 3v4M21 5h-4M5 17v4M7 19H3',
  print:    'M6 9V2h12v7M6 18H4a2 2 0 01-2-2v-5a2 2 0 012-2h16a2 2 0 012 2v5a2 2 0 01-2 2h-2M6 14h12v8H6z',
  clock:    'M12 22a10 10 0 100-20 10 10 0 000 20zM12 6v6l4 2',
  receipt:  'M5 2l1.5 1.5L8 2l1.5 1.5L11 2l1.5 1.5L14 2l1.5 1.5L17 2l1.5 1.5L20 2v20l-1.5-1.5L17 22l-1.5-1.5L14 22l-1.5-1.5L11 22l-1.5-1.5L8 22l-1.5-1.5L5 22V2zM8 8h8M8 12h8M8 16h5',
  cpu:      'M9 2v2M15 2v2M9 20v2M15 20v2M2 9h2M2 15h2M20 9h2M20 15h2M6 4h12a2 2 0 012 2v12a2 2 0 01-2 2H6a2 2 0 01-2-2V6a2 2 0 012-2zM9 9h6v6H9z',
  folder:   'M22 19a2 2 0 01-2 2H4a2 2 0 01-2-2V5a2 2 0 012-2h5l2 3h9a2 2 0 012 2z',
  alert:    'M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0zM12 9v4M12 17h.01',
};

export const Icon = ({ name, size = 16 }: { name: string; size?: number }) => {
  const s: React.CSSProperties = {
    width: size, height: size, fill: 'none', stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  };
  return <svg viewBox="0 0 24 24" style={s}><path d={ICON_PATHS[name] || ''} /></svg>;
};
