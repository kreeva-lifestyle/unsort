// The QC screens (canvas row "QC: counts the good pieces from each tailor").
// The home screen starts from the person, not the design: every tailor who
// holds work, the one job he is on and how many pieces he still has. A tap
// opens the count for exactly that job, so a piece cannot be booked to the
// wrong design. Below it, each running design with its whole sets — what is
// short, what lies without a partner — and the pieces that get no cutting or
// stitching and come straight from the store.
import { useState } from 'react';
import { T, alpha } from '../../../lib/theme';
import { useBackClose } from '../../../hooks/useBackClose';
import type { Ctx } from './FloorApp';
import { holders, idleTailors, qcPipes, type QcPipe } from './floorQcModel';
import { count, day, num, piece } from './floorWords';
import { Box, Card, Code, Ghost, Page, SORA, soft } from './floorUi';
import { Note, Sect } from './floorParts';
import QcCount, { type QcDone, type QcTarget } from './QcCount';
import { QcHistory, QcSaved } from './QcMore';

type View = { v: 'home' | 'history' } | { v: 'count'; t: QcTarget } | { v: 'saved'; s: QcDone };

export default function QcScreens({ ctx }: { ctx: Ctx }) {
  const [view, setView] = useState<View>({ v: 'home' });
  const home = () => { ctx.setSaid(''); setView({ v: 'home' }); };
  useBackClose(view.v !== 'home', home);
  if (view.v === 'history') return <QcHistory ctx={ctx} onBack={home} />;
  if (view.v === 'saved') return <QcSaved ctx={ctx} s={view.s} onDone={home} />;
  if (view.v === 'count') return <QcCount ctx={ctx} target={view.t} onBack={home} onSaved={s => setView({ v: 'saved', s })} />;
  return <Home ctx={ctx} go={setView} />;
}

const KV = ({ k, v, color }: { k: string; v: string; color?: string }) => (
  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10, fontSize: 13 }}>
    <span style={{ color: T.tx2 }}>{k}</span><span style={{ color: color ?? T.tx, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{v}</span>
  </div>
);

function PipeCard({ q }: { q: QcPipe }) {
  const { pipe, step, stats, planned } = q, due = step.due_date ?? pipe.due_date;
  const loose = stats.lines.filter(l => l.loose > 0);
  return (
    <Card style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10 }}>
        <span style={{ fontSize: 15, fontWeight: 600, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}><Code n={pipe.flow_number} sku={pipe.sku || pipe.title} /></span>
        {due && <span style={{ fontSize: 12, color: T.tx2, whiteSpace: 'nowrap' }}>{day(due, 'hi', true)} तक</span>}
      </div>
      <KV k="पूरे सेट" v={planned ? `${num(planned)} में से ${num(stats.sets)}` : num(stats.sets)} color={planned && stats.sets >= planned ? T.gr : undefined} />
      {stats.setSizes && <KV k="साइज़ के हिसाब से" v={stats.setSizes} />}
      <div style={{ borderTop: `1px solid ${T.bd}`, paddingTop: 6, display: 'flex', flexDirection: 'column', gap: 4 }}>
        {stats.lines.length === 0 && <span style={soft}>इस डिज़ाइन के पीस अभी तय नहीं हैं। एडमिन पाइपलाइन की QC में सेट के पीस जोड़ेगा।</span>}
        {stats.lines.map(l => {
          const all = l.short === 0 && l.got > 0;
          return <KV key={l.name} k={piece(l.name, 'hi')} color={all ? T.gr : undefined}
            v={`${num(l.got)} · ${all ? 'सब आ गए' : `${num(l.short)} कम`}${l.unsized > 0 && l.sizes ? ` · ${num(l.unsized)} बिना साइज़` : ''}`} />;
        })}
      </div>
      {loose.length > 0 && <span style={soft}>अकेले पीस, जोड़ी का इंतज़ार: {loose.map(l => count(l.loose, l.name, 'hi')).join(' · ')}</span>}
      <Note text={step.notes} />
    </Card>
  );
}

function Home({ ctx, go }: { ctx: Ctx; go: (v: View) => void }) {
  const { d } = ctx, hs = holders(d), pipes = qcPipes(d), idle = idleTailors(d);
  const store = pipes.filter(q => q.idle.length > 0);
  return (
    <Page gap={10}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        <h1 style={{ margin: 0, fontFamily: SORA, fontSize: 16, fontWeight: 700, lineHeight: 1.4 }}>पीस कौन लाया</h1>
        <span style={soft}>जिनके पास काम है, और वे किस काम पर हैं।</span>
      </div>
      {hs.map(h => (
        <button key={h.job.who_key} type="button" onClick={() => go({ v: 'count', t: { pipeId: h.pipe.id, giver: h.job.who, comps: h.job.component ? [h.job.component] : [] } })}
          style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 64, padding: '8px 12px', borderRadius: T.rLg, border: `1px solid ${alpha(T.ac, 0.33)}`, background: alpha(T.ac, 0.06), color: T.tx, fontFamily: 'inherit', textAlign: 'left', cursor: 'pointer' }}>
          <span style={{ display: 'flex', flexDirection: 'column', gap: 2, flexGrow: 1, minWidth: 0 }}>
            <span style={{ fontSize: 16, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{h.job.who}</span>
            <span style={{ fontSize: 13, color: T.tx2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}><Code n={h.pipe.flow_number} sku={h.pipe.sku || h.pipe.title} /> · {piece(h.job.component, 'hi')}</span>
          </span>
          <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', flexShrink: 0 }}>
            <span style={{ fontFamily: SORA, fontSize: 20, fontWeight: 800, lineHeight: 1.2 }}>{h.planned == null ? '—' : num(h.left)}</span>
            <span style={{ fontSize: 11, color: T.tx2 }}>उनके पास</span>
          </span>
        </button>
      ))}
      {hs.length === 0 && <Box tone="plain">अभी किसी दर्ज़ी के पास काम नहीं है।</Box>}
      {pipes.length > 0 && <Ghost wide onClick={() => go({ v: 'count', t: {} })}>कोई और · जॉब वर्कर या दूसरा नाम</Ghost>}
      {idle.length > 0 && <span style={soft}>अभी देने को कुछ नहीं: {idle.join(', ')}।</span>}
      <Sect>QC में आया</Sect>
      {pipes.length === 0 && <Box tone="plain">अभी QC के लिए कोई काम चालू नहीं है।</Box>}
      {pipes.map(q => <PipeCard key={q.pipe.id} q={q} />)}
      {store.length > 0 && <>
        <Sect>बिना काम के पीस</Sect>
        {store.map(q => (
          <button key={q.pipe.id} type="button" onClick={() => go({ v: 'count', t: { pipeId: q.pipe.id, giver: 'Store', comps: q.idle } })}
            style={{ display: 'flex', flexDirection: 'column', gap: 3, minHeight: 56, padding: '9px 12px', borderRadius: T.rLg, border: `1px solid ${T.bd}`, background: T.glass1, color: T.tx, fontFamily: 'inherit', textAlign: 'left', cursor: 'pointer' }}>
            <span style={{ fontSize: 14, fontWeight: 600 }}><Code n={q.pipe.flow_number} sku={q.pipe.sku || q.pipe.title} /> · {q.idle.map(c => piece(c, 'hi')).join(', ')}</span>
            <span style={soft}>इनकी कटिंग या सिलाई नहीं होती। स्टोर से आने पर {q.planned ? `हर एक के ${num(q.planned)} गिनें` : 'गिनकर लिखें'}।</span>
          </button>
        ))}
      </>}
      <div style={{ marginTop: 'auto', paddingTop: 4 }}><Ghost wide onClick={() => go({ v: 'history' })}>QC का पिछला काम</Ghost></div>
    </Page>
  );
}
