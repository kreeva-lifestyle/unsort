// Ready stock's two other screens: "Saved" (the lot, what is in stock now,
// Share PDF) and "Stock received" (the history of one design, its lots, and
// the designs finished lately). The PDF is today's ready stock note. A lot
// cannot be changed or removed here — tell admin (owner, 8 Dec 2026).
import { useState } from 'react';
import { T } from '../../../lib/theme';
import { friendlyError } from '../../../lib/friendlyError';
import { shareStockNote } from '../stockNote';
import { bySize } from '../flowSizes';
import type { FlowPipeline, FlowStep, FlowStockEntry } from '../../../types/flow';
import type { FloorPipe, FloorStep } from './floorApi';
import type { Ctx } from './FloorApp';
import type { StockDone } from './StockSend';
import { savedBy, sizeOrder, sizesFull } from './floorModel';
import { inStockLine, stockHistory, stockPipes } from './floorQcModel';
import { day, num } from './floorWords';
import { Box, Code, Ghost, Head, KIND_COLOR, LockNote, Page, Primary, chip, mono, soft } from './floorUi';
import { Dot, EntryCard, Row, Rows, SavedTop, Sect, Stat, Stats } from './floorParts';

/** "Share PDF": today's ready stock note for this design, through the phone's share sheet. */
function ShareNote({ pipe, step, wide }: { pipe: FloorPipe; step: FloorStep; wide?: boolean }) {
  const [state, setState] = useState<'' | 'busy' | 'done'>('');
  const [error, setError] = useState('');
  const share = async () => {
    setState('busy'); setError('');
    try {
      const rows = pipe.stock.slice().sort((a, b) => a.entry_date.localeCompare(b.entry_date) || a.created_at.localeCompare(b.created_at));
      const ok = await shareStockNote(pipe as unknown as FlowPipeline, step as unknown as FlowStep, rows as unknown as FlowStockEntry[], {}, { sizes: sizeOrder(pipe, pipe.stock.map(l => l.size)), label: '', parts: [] });
      setState(ok ? 'done' : '');
    } catch (e) { setError(friendlyError(e)); setState(''); }
  };
  return (<>
    <Ghost wide={wide} onClick={share} style={{ pointerEvents: state === 'busy' ? 'none' : 'auto', opacity: state === 'busy' ? 0.5 : 1 }}>{state === 'busy' ? 'Preparing…' : state === 'done' ? 'Share PDF again' : 'Share PDF'}</Ghost>
    {state === 'done' && wide && <span style={{ ...soft, color: T.gr, textAlign: 'center' }}>The stock note is ready.</span>}
    {error && <Box tone="err">{error}</Box>}
  </>);
}

export function StockSaved({ ctx, s, onDone }: { ctx: Ctx; s: StockDone; onDone: () => void }) {
  const { d } = ctx, sp = stockPipes(d).find(x => x.pipe.id === s.pipeId), pipe = sp?.pipe ?? d.pipelines.find(p => p.id === s.pipeId);
  const step = sp?.step ?? pipe?.steps.find(x => x.kind === 'stock'), w = savedBy(pipe, pipe?.stock, s.key)[0];
  return (
    <Page top={12}>
      <SavedTop title="Saved" sub="सेव हो गया" />
      {pipe && w && <EntryCard pipe={pipe} pill="Ready stock" color={KIND_COLOR.stock} tail={w.note ? ` · ${w.note}` : undefined}
        big={<>{num(w.qty)} pcs{w.sizes ? ` · ${sizesFull(w)}` : ''}</>} small={<>{day(w.date, 'en')} · by {d.person.name}</>} />}
      {sp && <Box tone="ok">{inStockLine(sp)}.{sp.inBySize ? ` By size: ${sp.inBySize}.` : ''}</Box>}
      {pipe && step && <ShareNote pipe={pipe} step={step} wide />}
      <LockNote lead="Wrong entry? Tell admin." rest="Only admin can change or remove a saved lot." />
      <div style={{ marginTop: 'auto' }}><Primary onClick={onDone}>Done</Primary></div>
    </Page>
  );
}

export function StockHistory({ ctx, onBack }: { ctx: Ctx; onBack: () => void }) {
  const { d } = ctx, pipes = stockPipes(d), h = stockHistory(d);
  const [id, setId] = useState<string | null>((pipes.find(p => p.pipe.stock.length > 0) ?? pipes[0])?.pipe.id ?? null);
  const sp = pipes.find(p => p.pipe.id === id) ?? null, lots = h.saves.filter(x => x.pipe.id === id);
  return (
    <Page gap={10}>
      <Head onBack={onBack} lang="en" title="Stock received" sub={sp ? <><Code n={sp.pipe.flow_number} sku={sp.pipe.sku || sp.pipe.title} /> · {d.person.name}</> : d.person.name}
        right={sp && sp.pipe.stock.length > 0 ? <ShareNote pipe={sp.pipe} step={sp.step} /> : undefined} />
      {pipes.length > 1 && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {pipes.map(p => <button key={p.pipe.id} type="button" aria-pressed={id === p.pipe.id} onClick={() => setId(p.pipe.id)} style={chip(id === p.pipe.id)}>F-{p.pipe.flow_number} {p.pipe.sku || p.pipe.title}</button>)}
      </div>}
      {!sp && <Box tone="plain">No design is running with a ready stock step.</Box>}
      {sp && <>
        <Stats cols={2}>
          <Stat label="In stock" value={num(sp.inStock)} sub={sp.planned ? `of ${num(sp.planned)} pcs` : 'pcs'} color={T.gr} />
          <Stat label="To come" value={sp.planned ? num(Math.max(0, sp.planned - sp.inStock)) : '—'} sub="pcs" color={T.yl} />
        </Stats>
        {sp.inBySize && <span style={{ fontSize: 13 }}><span style={{ color: T.tx2 }}>By size </span><span style={mono}>{sp.inBySize}</span></span>}
        <Sect>Lots</Sect>
        {lots.length === 0 && <span style={soft}>No lots yet for this design.</span>}
        {lots.length > 0 && <Rows>
          {lots.slice(0, 80).map((x, i) => (
            <Row key={x.key} first={i === 0}
              top={<><span style={{ ...mono, fontWeight: 600 }}>{num(x.qty)}</span> pcs{x.sizes ? ` · ${sizesFull(x)}` : ''}</>}
              bottom={[day(x.date, 'en'), x.note, x.by ? `by ${x.by}` : ''].filter(Boolean).join(' · ')} />
          ))}
        </Rows>}
      </>}
      <LockNote lead="Wrong lot? Tell admin." rest="A lot cannot be changed or removed here. Share PDF sends this stock history, as today." />
      {h.done.length > 0 && <>
        <Sect>Earlier pipelines</Sect>
        <Rows>
          {h.done.slice(0, 20).map((p, i) => {
            const total = p.stock.reduce((t, l) => t + Number(l.qty), 0), last = p.stock.map(l => l.entry_date).sort().pop();
            return <Row key={p.id} first={i === 0} right={<Dot color={T.gr}>Done</Dot>}
              top={<><Code n={p.flow_number} sku={p.sku || p.title} /> · {num(total)}{p.pieces ? ` of ${num(p.pieces)}` : ''} pcs</>}
              bottom={[last ? day(last, 'en') : '', bySize(p.stock, sizeOrder(p, p.stock.map(l => l.size)))].filter(Boolean).join(' · ')} />;
          })}
        </Rows>
      </>}
      <div style={{ marginTop: 'auto', paddingTop: 4 }}><Primary onClick={onBack}>Back to ready stock</Primary></div>
    </Page>
  );
}
