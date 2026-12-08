// The ready stock screens (canvas row "Ready stock"), in English as drawn.
// Nothing is typed until QC has whole sets: each design shows how many can
// still go to stock, and "Stock received" takes them size by size — never
// more than QC has passed. A saved lot can be shared as the stock note PDF
// and cannot be changed here (owner, 8 Dec 2026).
import { useState } from 'react';
import { T, alpha } from '../../../lib/theme';
import { useBackClose } from '../../../hooks/useBackClose';
import type { Ctx } from './FloorApp';
import { inStockLine, stockPipes, type StockPipe } from './floorQcModel';
import { dueLine, num } from './floorWords';
import { Box, Code, Ghost, Page, SORA, Tile, soft } from './floorUi';
import { Note } from './floorParts';
import StockSend, { type StockDone } from './StockSend';
import { StockHistory, StockSaved } from './StockMore';

type View = { v: 'home' | 'history' } | { v: 'send'; id: string } | { v: 'saved'; s: StockDone };

export default function StockScreens({ ctx }: { ctx: Ctx }) {
  const [view, setView] = useState<View>({ v: 'home' });
  const home = () => { ctx.setSaid(''); setView({ v: 'home' }); };
  useBackClose(view.v !== 'home', home);
  const pipes = stockPipes(ctx.d), sending = view.v === 'send' ? pipes.find(p => p.pipe.id === view.id) : undefined;
  if (view.v === 'history') return <StockHistory ctx={ctx} onBack={home} />;
  if (view.v === 'saved') return <StockSaved ctx={ctx} s={view.s} onDone={home} />;
  if (sending) return <StockSend ctx={ctx} sp={sending} onBack={home} onSaved={s => setView({ v: 'saved', s })} />;
  return <Home ctx={ctx} pipes={pipes} go={setView} />;
}

function Home({ ctx, pipes, go }: { ctx: Ctx; pipes: StockPipe[]; go: (v: View) => void }) {
  const ready = pipes.filter(p => p.canTotal == null || p.canTotal > 0), waiting = pipes.filter(p => p.canTotal === 0);
  const names = waiting.map(p => p.pipe.sku || p.pipe.title);
  return (
    <Page gap={10}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        <h1 style={{ margin: 0, fontFamily: SORA, fontSize: 16, fontWeight: 700, lineHeight: 1.4 }}>Can go to stock · तैयार माल</h1>
        <span style={soft}>Comes from QC by itself. Only whole sets can go.</span>
      </div>
      {ready.map(sp => {
        const due = dueLine(sp.step.due_date ?? sp.pipe.due_date, ctx.d.today, 'en');
        return (
          <button key={sp.pipe.id} type="button" onClick={() => go({ v: 'send', id: sp.pipe.id })}
            style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: 12, borderRadius: T.rLg, border: `1px solid ${alpha(T.ac, 0.33)}`, background: alpha(T.ac, 0.06), color: T.tx, fontFamily: 'inherit', textAlign: 'left', cursor: 'pointer' }}>
            <span style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
              <Tile sku={sp.pipe.sku} />
              <span style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0, flexGrow: 1 }}>
                <span style={{ fontFamily: SORA, fontSize: 18, fontWeight: 700, lineHeight: 1.2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}><Code n={sp.pipe.flow_number} sku={sp.pipe.sku || sp.pipe.title} /></span>
                <span style={{ fontSize: 13, color: T.tx2 }}>{sp.passed != null ? `QC has passed ${num(sp.passed)} · ${num(sp.canTotal ?? 0)} can still go to stock` : 'No QC step on this design'}</span>
                {due.text && <span style={{ fontSize: 12, color: due.late ? T.re : T.tx2 }}>{due.text}</span>}
              </span>
              {sp.canTotal != null && <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', flexShrink: 0, color: T.gr }}>
                <span style={{ fontFamily: SORA, fontSize: 26, fontWeight: 800, lineHeight: 1.1 }}>{num(sp.canTotal)}</span>
                <span style={{ fontSize: 11 }}>can go</span>
              </span>}
            </span>
            <span style={{ fontSize: 13 }}>{inStockLine(sp)}{sp.inBySize ? <span style={{ fontFamily: T.mono, color: T.tx2 }}> · {sp.inBySize}</span> : null}</span>
            <Note text={sp.step.notes} label="Note" />
          </button>
        );
      })}
      {ready.length === 0 && <Box tone="plain">Nothing can go to stock right now. A design shows here as soon as QC has whole sets of it.</Box>}
      {names.length > 0 && <span style={soft}>{names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]} show` : `${names[0]} shows`} here when QC has whole sets of {names.length > 1 ? 'them' : 'it'}.</span>}
      <div style={{ marginTop: 'auto', paddingTop: 4 }}><Ghost wide onClick={() => go({ v: 'history' })}>Stock received · पिछला काम</Ghost></div>
    </Page>
  );
}
