// The tailor's screens (canvas row "Tailor: one job at a time, in pipeline
// order"). He types nothing: QC's count fills his card. "अभी सिलना है" is the
// one job he is on — its pieces by size, what it waits for, admin's note and
// files — and the jobs after it stay locked until QC has passed every piece
// of this one (owner's strict rule, 7 Dec 2026). He can tell admin he is
// stuck.
import { useState } from 'react';
import { T, S } from '../../../lib/theme';
import { useBackClose } from '../../../hooks/useBackClose';
import type { Ctx } from './FloorApp';
import { stitchJobs, tailorHistory, type TailorJob } from './floorModel';
import { STATUS_HI, day, num, piece } from './floorWords';
import { Box, Code, Ghost, Page } from './floorUi';
import { Dot, JobCard, Note, Sect, SizeTable, Stat, Stats, STATUS_COLOR, Waits } from './floorParts';
import FloorFiles from './FloorFiles';
import FloorStuck from './FloorStuck';
import { TailorHistory, TailorLocked } from './TailorMore';

// The stuck sheet carries the job it was opened for, so a refresh cannot point it at another one.
type View = { v: 'home' | 'history' | 'files' } | { v: 'stuck'; id: string } | { v: 'locked'; i: number };
const jobId = (j: TailorJob) => `${j.job.step_id}|${j.job.component}`;

export default function TailorScreens({ ctx }: { ctx: Ctx }) {
  const [view, setView] = useState<View>({ v: 'home' });
  const home = () => { ctx.setSaid(''); setView({ v: 'home' }); };
  useBackClose(view.v !== 'home' && view.v !== 'stuck', home);
  const jobs = stitchJobs(ctx.d), cur = jobs[0];
  if (view.v === 'history') return <TailorHistory ctx={ctx} onBack={home} />;
  if (view.v === 'locked' && cur && jobs[view.i]) return <TailorLocked cur={cur} next={jobs[view.i]} onBack={home} />;
  if (view.v === 'files' && cur) return <FloorFiles person={ctx.d.person.id} pipe={cur.pipe} files={cur.files} stepWord="सिलाई" backWord="मेरे काम पर वापस" onBack={home} />;
  return (<>
    <Home ctx={ctx} jobs={jobs} go={setView} />
    {view.v === 'stuck' && cur && jobId(cur) === view.id && <FloorStuck ctx={ctx} pipe={cur.pipe} step={cur.step} what={`${piece(cur.job.component, 'hi')} · सिलाई`} onClose={home} />}
  </>);
}

function Home({ ctx, jobs, go }: { ctx: Ctx; jobs: TailorJob[]; go: (v: View) => void }) {
  const { d } = ctx, cur = jobs[0];
  // A job fully passed today: say so once, above the job that has opened.
  const justDone = tailorHistory(d).finished.find(f => f.date === d.today);
  const history = <Ghost onClick={() => go({ v: 'history' })} wide>पिछला काम</Ghost>;
  if (!cur) return (
    <Page>
      {justDone && <Box tone="ok"><Code n={justDone.pipe.flow_number} sku={justDone.pipe.sku || justDone.pipe.title} /> · {piece(justDone.component, 'hi')} पूरा हुआ। QC ने {num(justDone.planned)} में से {num(justDone.done)} पास किए।</Box>}
      <Box tone="plain">अभी आपके नाम कोई काम नहीं है। एडमिन काम देगा तो यहाँ दिखेगा।</Box>
      <div style={{ marginTop: 'auto' }}>{history}</div>
    </Page>
  );
  const st = cur.step.status === 'blocked' ? 'blocked' : cur.done > 0 ? 'active' : 'planned';
  const stuck = cur.step.status === 'blocked';
  return (
    <Page gap={10}>
      {justDone && <Box tone="ok"><Code n={justDone.pipe.flow_number} sku={justDone.pipe.sku || justDone.pipe.title} /> · {piece(justDone.component, 'hi')} पूरा हुआ। QC ने {num(justDone.planned)} में से {num(justDone.done)} पास किए।</Box>}
      <Sect right={<Dot color={STATUS_COLOR[st]}>{STATUS_HI[st]}</Dot>}>अभी सिलना है</Sect>
      <JobCard pipe={cur.pipe} line={piece(cur.job.component, 'hi')} due={cur.step.due_date ?? cur.pipe.due_date} today={d.today} lang="hi" strong />
      <Stats>
        <Stat label="सिलने हैं" value={cur.planned == null ? '—' : num(cur.planned)} color={T.ac2} />
        <Stat label="पास" value={num(cur.done)} color={T.gr} />
        <Stat label="बाकी" value={cur.planned == null ? '—' : num(cur.left)} color={T.yl} />
      </Stats>
      {(cur.rows.length > 1 || cur.rows.some(r => r.size)) && <SizeTable rows={cur.rows} heads={['साइज़', 'सिलने हैं', 'पास', 'बाकी']} doneWord="पूरा" />}
      <Waits waits={cur.waits} />
      <Note text={cur.step.notes} />
      {stuck && <Box tone="err"><b>एडमिन को बता दिया गया है कि काम अटका है।</b>{cur.step.stuck?.note ? ` ${cur.step.stuck.note}` : ''} एडमिन इसे ठीक करेगा।</Box>}
      <div style={{ display: 'grid', gridTemplateColumns: stuck ? 'minmax(0, 1fr)' : 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
        <Ghost onClick={() => go({ v: 'files' })}>फ़ाइलें · {cur.files.length}</Ghost>
        {!stuck && <button type="button" onClick={() => go({ v: 'stuck', id: jobId(cur) })} style={{ ...S.btnDanger, minHeight: 44, fontSize: 14, fontFamily: 'inherit' }}>अटक गए? बताएँ</button>}
      </div>
      {jobs.length > 1 && <>
        <Sect>इसके बाद</Sect>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {jobs.slice(1).map((j, k) => (
            <button key={`${j.job.step_id}${j.job.component}`} type="button" onClick={() => go({ v: 'locked', i: k + 1 })}
              style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 52, padding: '8px 12px', borderRadius: 8, border: `1px solid ${T.bd}`, background: T.glass1, color: T.tx2, fontFamily: 'inherit', textAlign: 'left', cursor: 'pointer' }}>
              <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={T.tx3} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
              <span style={{ display: 'flex', flexDirection: 'column', gap: 1, minWidth: 0, flexGrow: 1 }}>
                <span style={{ fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}><Code n={j.pipe.flow_number} sku={j.pipe.sku || j.pipe.title} /> · {piece(j.job.component, 'hi')}{j.planned != null ? ` · ${num(j.planned)} पीस` : ''}</span>
                {(j.step.due_date ?? j.pipe.due_date) && <span style={{ fontSize: 12 }}>{day(j.step.due_date ?? j.pipe.due_date, 'hi', true)} तक</span>}
              </span>
            </button>
          ))}
        </div>
      </>}
      <div style={{ marginTop: 'auto', paddingTop: 4 }}>{history}</div>
    </Page>
  );
}
