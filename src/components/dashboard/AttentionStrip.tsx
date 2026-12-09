// Dashboard — "Needs attention": the few things someone has to act on, one
// card each, each opening its screen (owner, 9 Dec 2026: stuck Flow steps and
// late purchase orders / job work took the place of dry clean and pending
// handovers). The numbers come from dashboard_summary. "Late" means what the
// Purchase Orders and Jobwork screens call late, so a card's count always
// agrees with the list it opens. A new card shows only to a user who can open
// that screen; overdue payments show as they always did.
import { T, Pill, alpha } from '../../lib/theme';

export type OverdueAlert = { name: string; amount: number; days: number };
export type StuckStep = { number: number; code: string | null; step: string; reason: string | null; by: string | null; days: number };
export type LateOrder = { number: number; vendor: string | null; days: number };
export interface Attention {
  overdue: OverdueAlert[];
  flowStuck: { count: number; top: StuckStep[] };
  poLate: { count: number; open: number; top: LateOrder[] };
  /** `open` = jobs with pieces still out; `noDate` of them have no "Expected back" date, the longest out `longestOut` days. */
  jwLate: { count: number; open: number; noDate: number; longestOut: number; top: LateOrder[] };
}
export const NO_ATTENTION: Attention = {
  overdue: [], flowStuck: { count: 0, top: [] }, poLate: { count: 0, open: 0, top: [] },
  jwLate: { count: 0, open: 0, noDate: 0, longestOut: 0, top: [] },
};

type Tone = 're' | 'yl' | 'neutral';
const line: React.CSSProperties = { fontSize: 11, color: T.tx2, margin: '0 0 3px' };
const quiet: React.CSSProperties = { fontSize: 11, color: T.tx3, margin: 0 };
const inr = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;
const since = (d: number) => (d > 0 ? `${d}d` : 'today');

function Card({ title, tone, value, sub, onOpen, children }: {
  title: string; tone: Tone; value: React.ReactNode; sub?: string; onOpen?: () => void; children: React.ReactNode;
}) {
  const hot = tone !== 'neutral', c = tone === 're' ? T.re : T.yl;
  const edge = hot ? alpha(c, 0.18) : T.bd;
  return (
    <div
      role={onOpen ? 'button' : undefined}
      tabIndex={onOpen ? 0 : undefined}
      onClick={onOpen}
      onKeyDown={e => { if (onOpen && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onOpen(); } }}
      onMouseEnter={e => { if (onOpen) e.currentTarget.style.borderColor = hot ? alpha(c, 0.35) : T.bd2; }}
      onMouseLeave={e => { e.currentTarget.style.borderColor = edge; e.currentTarget.style.borderLeftColor = hot ? c : T.bd2; }}
      style={{ background: hot ? alpha(c, 0.08) : T.glass2, backdropFilter: 'blur(16px)', WebkitBackdropFilter: 'blur(16px)', border: `1px solid ${edge}`, borderLeft: `3px solid ${hot ? c : T.bd2}`, borderRadius: T.rLg, padding: '12px 14px', cursor: onOpen ? 'pointer' : 'default', transition: T.transition, display: 'flex', flexDirection: 'column', gap: 8, minHeight: 110, minWidth: 0 }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
        <Pill tone={tone} dot>{title}</Pill>
        <div style={{ textAlign: 'right', flexShrink: 0 }}>
          <span style={{ fontFamily: T.sora, fontSize: 18, fontWeight: 700, color: hot ? c : T.tx3, lineHeight: 1 }}>{value}</span>
          {sub && <div style={{ fontSize: 10, color: T.tx3, marginTop: 2 }}>{sub}</div>}
        </div>
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>{children}</div>
    </div>
  );
}

/** One item: what it is on the left (cut short when long), the number that matters on the right (never cut). */
const Row = ({ what, fact, tone }: { what: React.ReactNode; fact: string; tone?: string }) => (
  <p style={{ ...line, display: 'flex', alignItems: 'baseline', gap: 8, minWidth: 0 }}>
    <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{what}</span>
    <span style={{ flexShrink: 0, fontFamily: T.mono, color: tone ?? T.tx2 }}>{fact}</span>
  </p>
);
const More = ({ n }: { n: number }) => (n > 0 ? <p style={quiet}>+{n} more</p> : null);

export default function AttentionStrip({ alerts: a, navigateTo, can }: {
  alerts: Attention;
  navigateTo?: (tab: string) => void;
  can: { flow: boolean; purchaseorders: boolean; jobwork: boolean };
}) {
  const open = (tab: string) => (navigateTo ? () => navigateTo(tab) : undefined);
  const f = a.flowStuck, p = a.poLate, j = a.jwLate;
  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10, marginTop: 4 }}>
        <div style={{ width: 6, height: 6, borderRadius: 3, background: T.ac, boxShadow: `0 0 12px ${T.ac}` }} />
        <div style={{ fontFamily: T.sora, fontSize: 12, fontWeight: 600, color: T.tx, letterSpacing: -0.1 }}>Needs attention</div>
        <div style={{ flex: 1, height: 1, background: `linear-gradient(90deg, ${T.bd} 0%, transparent 100%)` }} />
      </div>
      <div className="three-things" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 10, marginBottom: 14 }}>
        <Card title="Overdue Payments" tone={a.overdue.length > 0 ? 're' : 'neutral'} value={inr(a.overdue.reduce((s, o) => s + o.amount, 0))}
          sub={a.overdue.length > 0 ? `${a.overdue.length} challan${a.overdue.length !== 1 ? 's' : ''}` : undefined} onOpen={open('challan')}>
          {a.overdue.slice(0, 2).map((o, i) => <Row key={i} what={o.name} fact={`${inr(o.amount)} · ${o.days}d`} />)}
          {a.overdue.length === 0 && <p style={quiet}>All caught up</p>}
        </Card>

        {can.flow && <Card title="Flow Steps Stuck" tone={f.count > 0 ? 're' : 'neutral'} value={f.count} onOpen={open('flow')}>
          {f.top.slice(0, 2).map((s, i) => (
            <Row key={i} what={<>F-{s.number}{s.code ? ` ${s.code}` : ''} · {s.step}{s.reason ? ` — ${s.reason}` : ''}{s.by ? ` (${s.by})` : ''}</>} fact={since(s.days)} tone={T.re} />
          ))}
          <More n={f.count - Math.min(2, f.top.length)} />
          {f.count === 0 && <p style={quiet}>Nothing stuck</p>}
        </Card>}

        {can.purchaseorders && <Card title="Purchase Orders Late" tone={p.count > 0 ? 're' : 'neutral'} value={p.count}
          sub={p.open > 0 ? `of ${p.open} open` : undefined} onOpen={open('purchaseorders')}>
          {p.top.slice(0, 2).map(o => <Row key={o.number} what={<>PO #{o.number} · {o.vendor || '—'}</>} fact={`${o.days}d late`} tone={T.re} />)}
          <More n={p.count - Math.min(2, p.top.length)} />
          {p.count === 0 && <p style={quiet}>{p.open > 0 ? 'All within their date' : 'No open orders'}</p>}
        </Card>}

        {can.jobwork && <Card title="Job Work Late" tone={j.count > 0 ? 're' : j.noDate > 0 ? 'yl' : 'neutral'} value={j.count}
          sub={j.open > 0 ? `of ${j.open} out` : undefined} onOpen={open('jobwork')}>
          {j.top.slice(0, 2).map(o => <Row key={o.number} what={<>JW #{o.number} · {o.vendor || '—'}</>} fact={`${o.days}d late`} tone={T.re} />)}
          <More n={j.count - Math.min(2, j.top.length)} />
          {j.noDate > 0 && <p style={{ ...line, color: T.yl, margin: 0 }}>{j.noDate} out with no "Expected back" date · longest {since(j.longestOut)}</p>}
          {j.count === 0 && j.noDate === 0 && <p style={quiet}>{j.open > 0 ? 'All within their date' : 'Nothing out'}</p>}
        </Card>}
      </div>
    </>
  );
}
