// The tailor's two other screens: a locked job ("पहले DRS230 पूरा करें" —
// what he still has to hand in before the next one opens) and his history
// (what QC wrote down from him, and the jobs fully passed).
import { T } from '../../../lib/theme';
import type { Ctx } from './FloorApp';
import { leftBySize, tailorHistory, type TailorJob } from './floorModel';
import { count, day, num, piece } from './floorWords';
import { Card, Code, Head, Page, Primary, Tile, mono, soft, SORA } from './floorUi';
import { Dot, Row, Rows, Sect, Stat, Stats } from './floorParts';

export function TailorLocked({ cur, next, onBack }: { cur: TailorJob; next: TailorJob; onBack: () => void }) {
  const curCode = cur.pipe.sku || cur.pipe.title, nextCode = next.pipe.sku || next.pipe.title;
  const due = cur.step.due_date ?? cur.pipe.due_date;
  return (
    <Page>
      <Head onBack={onBack} lang="hi" title={`पहले ${curCode} पूरा करें`}
        sub={<><Code n={next.pipe.flow_number} sku={nextCode} /> · {piece(next.job.component, 'hi')}{next.planned != null ? ` · ${num(next.planned)} पीस` : ''} · अभी बंद है</>} />
      <Card style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
        <Tile sku={cur.pipe.sku} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
          <span style={{ fontFamily: SORA, fontSize: 26, fontWeight: 800, lineHeight: 1.1, color: T.yl }}>{cur.planned == null ? '—' : num(cur.left)}</span>
          <span style={{ fontSize: 15, fontWeight: 600 }}>{piece(cur.job.component, 'hi', true)} देने बाकी हैं</span>
          {leftBySize(cur.rows) && <span style={{ ...mono, fontSize: 13, color: T.tx2 }}>{leftBySize(cur.rows)}</span>}
          <span style={{ fontSize: 12, color: T.tx2 }}><span style={{ ...mono, fontSize: 11, color: T.tx3 }}>F-{cur.pipe.flow_number}</span>{due ? ` · ${day(due, 'hi', true)} तक` : ''}</span>
        </div>
      </Card>
      <span style={{ fontSize: 14, lineHeight: 1.6 }}>
        जब QC {curCode} के {cur.planned == null ? 'सभी' : `सभी ${count(cur.planned, cur.job.component, 'hi')}`} पास कर देगा, तब {nextCode} अपने आप खुल जाएगा।
      </span>
      <span style={soft}>काम पूरा नहीं हो पा रहा? अपने काम पर “अटक गए? बताएँ” दबाएँ। एडमिन आपका काम बदल सकता है।</span>
      <div style={{ marginTop: 'auto' }}><Primary onClick={onBack}>मेरे काम पर वापस</Primary></div>
    </Page>
  );
}

export function TailorHistory({ ctx, onBack }: { ctx: Ctx; onBack: () => void }) {
  const h = tailorHistory(ctx.d);
  return (
    <Page gap={10}>
      <Head onBack={onBack} lang="hi" title="पिछला काम" sub={`${ctx.d.person.name} · QC की गिनती से`} />
      <Stats cols={2}>
        <Stat label="इस महीने पास" value={num(h.monthPassed)} sub="पीस" color={T.gr} />
        <Stat label="पूरे हुए काम" value={h.monthFinished} sub="इस महीने" color={T.ac2} />
      </Stats>
      <Sect>QC में जमा</Sect>
      {h.passed.length === 0 && <span style={soft}>QC ने अभी आपसे कुछ जमा नहीं किया है।</span>}
      {h.passed.length > 0 && <Rows>
        {h.passed.slice(0, 40).map(({ r, pipe }, i) => (
          <Row key={r.id} first={i === 0}
            top={<><span style={{ ...mono, fontWeight: 600 }}>{num(Number(r.qty))}</span> पीस · {piece(r.component, 'hi')}{r.size ? ` ${r.size}` : ''}</>}
            bottom={<>{day(r.entry_date, 'hi')} · F-{pipe.flow_number} {pipe.sku || pipe.title}{r.entered_by ? ` · ${r.entered_by} ने लिखा` : ''}</>} />
        ))}
      </Rows>}
      {h.finished.length > 0 && <>
        <Sect>पूरे हुए काम</Sect>
        <Rows>
          {h.finished.slice(0, 20).map((f, i) => (
            <Row key={`${f.pipe.id}${f.component}`} first={i === 0}
              top={<><Code n={f.pipe.flow_number} sku={f.pipe.sku || f.pipe.title} /> · {piece(f.component, 'hi')}</>}
              bottom={<>{num(f.planned)} में से {num(f.done)} पास{f.date ? ` · ${day(f.date, 'hi')}` : ''}</>}
              right={<Dot color={T.gr}>पूरा</Dot>} />
          ))}
        </Rows>
      </>}
      <div style={{ marginTop: 'auto', paddingTop: 4 }}><Primary onClick={onBack}>मेरे काम पर वापस</Primary></div>
    </Page>
  );
}
