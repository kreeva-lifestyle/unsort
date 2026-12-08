// The cutting master's screens (canvas row "Cutting master"). "अभी काटना है"
// is the one design he is on: its pieces with what is cut and what is left,
// what it waits for (the fabric), admin's note and files, and one button to
// write down what he cut. The designs after it are listed in the order admin
// set; he can tell admin he is stuck. He removes nothing: a wrong entry is
// admin's to fix (owner, 8 Dec 2026).
import { useState } from 'react';
import { T, S } from '../../../lib/theme';
import { useBackClose } from '../../../hooks/useBackClose';
import { parseSplit } from '../flowSizes';
import type { Ctx } from './FloorApp';
import { cutQueue, leftBySize, type CutView } from './floorModel';
import { STATUS_HI, day, num, piece } from './floorWords';
import { Box, Ghost, Page, Primary, mono } from './floorUi';
import { Dot, JobCard, Note, Sect, SizeTable, Stat, Stats, STATUS_COLOR, Waits, setLine } from './floorParts';
import FloorFiles from './FloorFiles';
import FloorStuck from './FloorStuck';
import CutEnter, { type CutDone } from './CutEnter';
import { CutHistory, CutSaved } from './CutMore';

// The form and the stuck sheet carry the step they were opened for: the picture refreshes by itself, and if the job
// at the top changes meanwhile they close instead of quietly pointing at another design.
type View = { v: 'home' | 'history' | 'files' } | { v: 'enter' | 'stuck'; id: string } | { v: 'saved'; s: CutDone };

export default function CutScreens({ ctx }: { ctx: Ctx }) {
  const [view, setView] = useState<View>({ v: 'home' });
  const home = () => { ctx.setSaid(''); setView({ v: 'home' }); };
  useBackClose(view.v !== 'home' && view.v !== 'stuck', home);
  const q = cutQueue(ctx.d), cur = q[0];
  if (view.v === 'history') return <CutHistory ctx={ctx} onBack={home} />;
  if (view.v === 'saved') return <CutSaved ctx={ctx} s={view.s} onDone={home} />;
  if (view.v === 'enter' && cur?.step.id === view.id) return <CutEnter ctx={ctx} view={cur} onBack={home} onSaved={s => setView({ v: 'saved', s })} />;
  if (view.v === 'files' && cur) return <FloorFiles person={ctx.d.person.id} pipe={cur.pipe} files={cur.files} stepWord="कटिंग" backWord="कटिंग पर वापस" onBack={home} />;
  return (<>
    <Home ctx={ctx} q={q} go={setView} />
    {view.v === 'stuck' && cur?.step.id === view.id && <FloorStuck ctx={ctx} pipe={cur.pipe} step={cur.step} what="कटिंग" onClose={home} />}
  </>);
}

function Home({ ctx, q, go }: { ctx: Ctx; q: CutView[]; go: (v: View) => void }) {
  const { d } = ctx, cur = q[0];
  const history = <Ghost onClick={() => go({ v: 'history' })} wide>पिछला काम</Ghost>;
  if (!cur) return (
    <Page>
      <Box tone="plain">अभी काटने को कुछ नहीं है। एडमिन नया काम चालू करेगा तो यहाँ दिखेगा।</Box>
      <div style={{ marginTop: 'auto' }}>{history}</div>
    </Page>
  );
  const stuck = cur.step.status === 'blocked';
  const st = stuck ? 'blocked' : cur.lines.some(l => l.done > 0) ? 'active' : 'planned';
  const pieces = cur.lines.some(l => l.component), whole = cur.lines[0];
  return (
    <Page gap={10}>
      <Sect right={<Dot color={STATUS_COLOR[st]}>{STATUS_HI[st]}</Dot>}>अभी काटना है</Sect>
      <JobCard pipe={cur.pipe} line={setLine(cur)} due={cur.step.due_date ?? cur.pipe.due_date} today={d.today} lang="hi" strong />
      {pieces
        ? <SizeTable heads={['पीस', 'काटने हैं', 'कट गए', 'बाकी']} doneWord="पूरा"
            rows={cur.lines.map(l => ({ size: l.component, name: piece(l.component, 'hi'), planned: l.planned, done: l.done, left: l.left, leftText: leftBySize(l.rows) }))} />
        : whole.rows.some(r => r.size)
          ? <SizeTable heads={['साइज़', 'काटने हैं', 'कट गए', 'बाकी']} doneWord="पूरा" rows={whole.rows} />
          : <Stats>
              <Stat label="काटने हैं" value={whole.planned == null ? '—' : num(whole.planned)} color={T.ac2} />
              <Stat label="कट गए" value={num(whole.done)} color={T.gr} />
              <Stat label="बाकी" value={whole.planned == null ? '—' : num(whole.left)} color={T.yl} />
            </Stats>}
      <Waits waits={cur.waits} />
      <Note text={cur.step.notes} />
      {stuck && <Box tone="err"><b>एडमिन को बता दिया गया है कि काम अटका है।</b>{cur.step.stuck?.note ? ` ${cur.step.stuck.note}` : ''} जो कट सकता है वह काटकर लिखते रहें।</Box>}
      <div style={{ display: 'grid', gridTemplateColumns: stuck ? 'minmax(0, 1fr)' : 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
        <Ghost onClick={() => go({ v: 'files' })}>फ़ाइलें · {cur.files.length}</Ghost>
        {!stuck && <button type="button" onClick={() => go({ v: 'stuck', id: cur.step.id })} style={{ ...S.btnDanger, minHeight: 44, fontSize: 14, fontFamily: 'inherit' }}>अटक गए? बताएँ</button>}
      </div>
      <Primary onClick={() => go({ v: 'enter', id: cur.step.id })}>जो काटा वह लिखें</Primary>
      {q.length > 1 && <>
        <Sect>इसके बाद</Sect>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {q.slice(1).map((j, k) => {
            const due = j.step.due_date ?? j.pipe.due_date, held = j.step.status === 'blocked';
            return (
              <div key={j.step.id} style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 46, padding: '6px 12px', borderRadius: T.rLg, border: `1px solid ${T.bd}`, background: T.glass1, boxSizing: 'border-box' }}>
                <span style={{ ...mono, fontSize: 12, color: T.tx3, width: 14, flexShrink: 0 }}>{k + 2}</span>
                <span style={{ flexGrow: 1, minWidth: 0, fontSize: 13, color: T.tx2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  <span style={{ ...mono, fontSize: 11, color: T.tx3, marginRight: 6 }}>F-{j.pipe.flow_number}</span>
                  {[j.pipe.sku || j.pipe.title, setLine(j, false), parseSplit(j.pipe.sizes).map(l => l.size).join(' ') || 'बिना साइज़'].filter(Boolean).join(' · ')}
                </span>
                {held ? <span style={{ fontSize: 12, color: T.re, whiteSpace: 'nowrap' }}>अटका</span>
                  : due && <span style={{ fontSize: 12, color: T.tx2, whiteSpace: 'nowrap' }}>{day(due, 'hi', true)} तक</span>}
              </div>
            );
          })}
        </div>
      </>}
      <div style={{ marginTop: 'auto', paddingTop: 4 }}>{history}</div>
    </Page>
  );
}
