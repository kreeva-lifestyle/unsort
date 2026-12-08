// QC's two other screens. "सेव हो गया" says what the count did: to the
// giver's own card (how many he still holds, and whether his next job opens)
// and to the whole sets of the design (and which piece the next set waits
// for). The history lists every count. Neither has a remove button: a wrong
// count is put right by admin (owner, 8 Dec 2026).
import { T } from '../../../lib/theme';
import type { Ctx } from './FloorApp';
import type { QcDone } from './QcCount';
import { lc, leftBySize, savedBy, sizesAfter, stitchJobs } from './floorModel';
import { holders, qcHistory, qcPipes } from './floorQcModel';
import { count, day, num, piece } from './floorWords';
import { Box, Head, KIND_COLOR, LockNote, Page, Primary, mono, soft } from './floorUi';
import { EntryCard, Row, Rows, SavedTop, Sect, Stat, Stats } from './floorParts';

export function QcSaved({ ctx, s, onDone }: { ctx: Ctx; s: QcDone; onDone: () => void }) {
  const { d } = ctx;
  const pipe = d.pipelines.find(p => p.id === s.pipeId), q = qcPipes(d).find(x => x.pipe.id === s.pipeId);
  const w = savedBy(pipe, pipe?.qc, s.key);   // one line for each piece that came in together
  const jobs = stitchJobs(d).filter(j => j.job.who_key === lc(s.giver));
  const job = jobs.find(j => j.pipe.id === s.pipeId && j.job.component === s.job);
  const next = jobs.find(j => j.job.seq === 1);
  // The pieces every one of which is already in a set: the next whole set waits for one more of these.
  const need = q ? q.stats.lines.filter(l => l.short > 0 && l.loose === 0) : [];
  const from = (c: string) => holders(d).filter(h => h.pipe.id === s.pipeId && h.job.component === c).map(h => h.job.who);
  return (
    <Page top={12}>
      <SavedTop title="सेव हो गया" />
      {pipe && w[0] && <EntryCard pipe={pipe} pill="QC में आया" color={KIND_COLOR.qc} tail={` · ${s.giver} से`}
        big={<>{w.map(x => count(x.qty, x.component, 'hi')).join(' + ')}{w[0].sizes ? ` · ${w[0].sizes}` : ''}</>} small={<>{day(w[0].date, 'hi')} · {d.person.name}</>} />}
      {s.tailor && <Box tone="plain">
        {job
          ? <>{s.giver} के काम में अब {job.planned != null ? `${num(job.planned)} में से ` : ''}{num(job.done)} पूरे दिखेंगे।
              {job.planned != null && ` उनके पास अभी ${count(job.left, s.job, 'hi')} बाकी हैं${leftBySize(job.rows) ? `: ${leftBySize(job.rows)}` : ''}।`}
              {jobs.length > 1 && ' उनका अगला काम बंद रहेगा।'}</>
          : <>{s.giver} का यह काम पूरा हो गया।{next ? ` उनका अगला काम अब खुल गया है: F-${next.pipe.flow_number} ${next.pipe.sku || next.pipe.title} · ${piece(next.job.component, 'hi')}।` : ''}</>}
      </Box>}
      {q && <Box tone="ok">
        {q.planned && q.stats.sets >= q.planned
          ? `${q.pipe.sku || q.pipe.title} के सभी सेट पूरे हो गए: ${num(q.planned)} में से ${num(q.stats.sets)}।`
          : <>पूरे सेट अभी {q.planned ? `${num(q.planned)} में से ${num(q.stats.sets)} ही` : num(q.stats.sets)} हैं।
              {need.length > 0 && ` एक और सेट के लिए ${need.map(l => { const w = from(l.name); return `${w.length ? `${w.join(', ')} से ` : ''}${piece(l.name, 'hi')}`; }).join(' और ')} चाहिए।`}</>}
      </Box>}
      <LockNote lead="ग़लत लिखा गया? एडमिन को बताएँ।" rest="सेव की हुई एंट्री सिर्फ़ एडमिन बदल या हटा सकता है।" />
      <div style={{ marginTop: 'auto' }}><Primary onClick={onDone}>अगला व्यक्ति</Primary></div>
    </Page>
  );
}

export function QcHistory({ ctx, onBack }: { ctx: Ctx; onBack: () => void }) {
  const { d } = ctx, h = qcHistory(d), pipes = qcPipes(d), one = pipes.length === 1 ? pipes[0] : null;
  const sets = pipes.reduce((t, q) => t + q.stats.sets, 0);
  return (
    <Page gap={10}>
      <Head onBack={onBack} lang="hi" title="QC का पिछला काम" sub={one ? `F-${one.pipe.flow_number} ${one.pipe.sku || one.pipe.title} · ${d.person.name}` : d.person.name} />
      <Stats cols={2}>
        <Stat label="आज पास" value={num(h.todayQty)} sub="पीस" color={T.gr} />
        <Stat label="पूरे सेट" value={one?.planned ? `${num(one.planned)} में से ${num(sets)}` : num(sets)} sub={one ? one.stats.setSizes || undefined : `${pipes.length} चालू काम में`} color={T.ac2} />
      </Stats>
      {h.givers.length > 0 && <>
        <Sect>किसने क्या दिया</Sect>
        <Rows>
          {h.givers.map((g, i) => (
            <Row key={g.name} first={i === 0} top={g.name}
              right={<span style={{ fontSize: 13, color: T.tx2, textAlign: 'right' }}>{g.parts.map(p => count(p.qty, p.component, 'hi')).join(' · ')}</span>} />
          ))}
        </Rows>
      </>}
      <Sect>एंट्री</Sect>
      {h.saves.length === 0 && <span style={soft}>अभी QC में कुछ जमा नहीं हुआ है।</span>}
      {h.saves.length > 0 && <Rows>
        {h.saves.slice(0, 80).map((x, i) => (
          <Row key={x.key} first={i === 0}
            top={<><span style={{ ...mono, fontWeight: 600 }}>{num(x.qty)}</span> पीस · {piece(x.component, 'hi')}{sizesAfter(x.sizes)}</>}
            bottom={<>{day(x.date, 'hi')} · {x.giver || '—'} · F-{x.pipe.flow_number} {x.pipe.sku || x.pipe.title}</>} />
        ))}
      </Rows>}
      <LockNote lead="कुछ ग़लत है? एडमिन को बताएँ।" rest="यहाँ से एंट्री बदली या हटाई नहीं जा सकती।" />
      <div style={{ marginTop: 'auto', paddingTop: 4 }}><Primary onClick={onBack}>QC पर वापस</Primary></div>
    </Page>
  );
}
