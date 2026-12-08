// The cutting master's two other screens: "सेव हो गया" (what he just wrote,
// what it did — the cutting finished, whose screen the pieces now show on —
// and what to cut next) and his history. Neither has a remove button: a
// wrong entry is put right by admin (owner, 8 Dec 2026).
import { T } from '../../../lib/theme';
import type { Ctx } from './FloorApp';
import type { CutDone } from './CutEnter';
import { cutHistory, cutLines, cutQueue, leftBySize, savedBy, sizesAfter, stitchersOf } from './floorModel';
import { count, day, num, piece } from './floorWords';
import { Box, Code, Head, KIND_COLOR, LockNote, Page, Primary, mono, soft } from './floorUi';
import { EntryCard, Row, Rows, SavedTop, Sect, Stat, Stats, setLine } from './floorParts';

export function CutSaved({ ctx, s, onDone }: { ctx: Ctx; s: CutDone; onDone: () => void }) {
  const { d } = ctx;
  const pipe = d.pipelines.find(p => p.id === s.pipeId), step = pipe?.steps.find(x => x.id === s.stepId);
  const next = cutQueue(d)[0], w = savedBy(pipe, pipe?.cuts, s.key)[0];
  if (!pipe || !step || !w) return <Page top={28}><SavedTop title="सेव हो गया" /><div style={{ marginTop: 'auto' }}><Primary onClick={onDone}>ठीक है</Primary></div></Page>;
  const code = pipe.sku || pipe.title, lines = cutLines(pipe, step), line = lines.find(l => l.component === w.component);
  const who = stitchersOf(pipe, w.component);
  const left = lines.filter(l => l.left > 0);
  const extra = line ? line.rows.reduce((t, r) => t + (r.planned == null ? 0 : Math.max(0, r.done - r.planned)), 0) : 0;
  return (
    <Page top={12}>
      <SavedTop title="सेव हो गया" />
      <EntryCard pipe={pipe} pill="कटिंग" color={KIND_COLOR.cutting} big={<>{count(w.qty, w.component, 'hi')}{w.sizes ? ` · ${w.sizes}` : ''}</>} small={<>{day(w.date, 'hi')} · {d.person.name}</>} />
      <Box tone="ok">
        {step.status === 'done'
          ? `${code} की कटिंग पूरी हो गई${step.qty_planned != null ? `: ${num(step.qty_planned)} में से ${num(step.qty_done)} सेट` : ''}।`
          : line && line.planned != null ? `${piece(w.component, 'hi')}: ${num(line.planned)} में से ${num(line.done)} कट गए।` : `${code}: लिख लिया गया।`}
        {who.length > 0 && ` ये ${count(w.qty, w.component, 'hi')} अब ${who.join(', ')} की स्क्रीन पर दिख रहे हैं।`}
      </Box>
      {extra > 0 && <Box tone="warn">{piece(w.component, 'hi')}: तय गिनती से {num(extra)} ज़्यादा कटे हैं। सेव हो गया। एडमिन को कटिंग पर पीली लाइन दिखेगी।</Box>}
      <LockNote lead="ग़लत लिखा गया? एडमिन को बताएँ।" rest="सेव की हुई एंट्री सिर्फ़ एडमिन बदल या हटा सकता है।" />
      <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 10 }}>
        <span style={{ fontSize: 13, color: T.tx2, textAlign: 'center' }}>
          {!next ? 'अभी और कुछ काटना नहीं है।'
            : next.step.id === step.id ? `इसी में अभी बाकी: ${left.map(l => `${piece(l.component, 'hi')} ${leftBySize(l.rows) || num(l.left)}`).join(' · ') || '—'}`
            : <>इसके बाद काटना है: <Code n={next.pipe.flow_number} sku={next.pipe.sku || next.pipe.title} />{setLine(next, false) ? ` · ${setLine(next, false)}` : ''}</>}
        </span>
        <Primary onClick={onDone}>ठीक है</Primary>
      </div>
    </Page>
  );
}

export function CutHistory({ ctx, onBack }: { ctx: Ctx; onBack: () => void }) {
  const h = cutHistory(ctx.d);
  return (
    <Page gap={10}>
      <Head onBack={onBack} lang="hi" title="पिछला काम" sub={`${ctx.d.person.name} · आपकी लिखी एंट्री`} />
      <Stats cols={2}>
        <Stat label="इस हफ़्ते काटे" value={num(h.week)} sub="पीस" color={KIND_COLOR.cutting} />
        <Stat label="कटिंग पूरी" value={h.finished} sub="ऑर्डर" color={T.gr} />
      </Stats>
      <Sect>एंट्री</Sect>
      {h.saves.length === 0 && <span style={soft}>आपने अभी कोई कटिंग नहीं लिखी है।</span>}
      {h.saves.length > 0 && <Rows>
        {h.saves.slice(0, 60).map((x, i) => (
          <Row key={x.key} first={i === 0}
            top={<><span style={{ ...mono, fontWeight: 600 }}>{num(x.qty)}</span> पीस · {piece(x.component, 'hi')}{sizesAfter(x.sizes)}</>}
            bottom={<>{day(x.date, 'hi')} · F-{x.pipe.flow_number} {x.pipe.sku || x.pipe.title}</>} />
        ))}
      </Rows>}
      <LockNote lead="कुछ ग़लत है? एडमिन को बताएँ।" rest="यहाँ से एंट्री बदली या हटाई नहीं जा सकती।" />
      <div style={{ marginTop: 'auto', paddingTop: 4 }}><Primary onClick={onBack}>कटिंग पर वापस</Primary></div>
    </Page>
  );
}
