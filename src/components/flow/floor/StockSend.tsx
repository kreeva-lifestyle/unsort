// "Stock received" — add a lot to ready stock (canvas board "Ready stock 2").
// One box for each size, each showing how many whole sets of that size QC
// has passed and are not in stock yet; a size with none is closed. The
// server refuses more than QC has passed, size by size and in all.
import { useRef, useState } from 'react';
import { floorStock, newKey, type Lot } from './floorApi';
import type { Ctx } from './FloorApp';
import type { StockPipe } from './floorQcModel';
import { day, num, refusal } from './floorWords';
import { Box, Code, Ghost, Head, Label, Page, Primary, SizeBoxes, dateField, field, soft, type SizeBox } from './floorUi';

/** Which save the "Saved" screen is about: it reads what was written from the fresh picture, by the save's key. */
export interface StockDone { pipeId: string; key: string }

export default function StockSend({ ctx, sp, onBack, onSaved }: { ctx: Ctx; sp: StockPipe; onBack: () => void; onSaved: (s: StockDone) => void }) {
  const { d } = ctx, { pipe, step } = sp, code = pipe.sku || pipe.title;
  const [val, setVal] = useState<Record<string, string>>({});
  const [date, setDate] = useState(d.today);
  const [note, setNote] = useState('');
  const key = useRef(newKey());

  const boxes: SizeBox[] = sp.rows.map(r => ({ key: r.size, label: r.size || 'pcs', hint: r.can == null ? '' : r.can > 0 ? `${num(r.can)} can go` : 'none yet', fixed: r.can === 0 ? 0 : undefined }));
  const lots: Lot[] = boxes.filter(b => b.fixed == null).map(b => ({ size: b.key || null, qty: Number(val[b.key] || 0) })).filter(l => l.qty > 0);
  const total = lots.reduce((t, l) => t + l.qty, 0);
  const sizes = lots.some(l => l.size) ? lots.map(l => `${l.size ?? 'no size'} ${num(l.qty)}`).join(' · ') : '';
  const none = sp.rows.filter(r => r.can === 0 && r.size).map(r => r.size);
  const clear = () => ctx.setSaid('');
  // "All 3": every size up to what can go, never more in all than QC has passed.
  const all = () => {
    let room = sp.canTotal ?? Infinity; const next: Record<string, string> = {};
    for (const r of sp.rows) { const n = Math.min(r.can ?? 0, room); if (n > 0) { next[r.size] = String(n); room -= n; } }
    setVal(next); clear();
  };
  const save = async () => {
    if (!total) return ctx.setSaid(refusal('nothing', {}, 'en'));
    if (!date || date > d.today) return ctx.setSaid(refusal('future_date', {}, 'en'));
    for (const r of sp.rows) { const typed = Number(val[r.size] || 0); if (r.can != null && typed > r.can) return ctx.setSaid(r.size ? refusal('over_size', { size: r.size, can: r.can, typed }, 'en') : `Only ${num(r.can)} can still go to stock. You typed ${num(typed)}.`); }
    if (sp.canTotal != null && total > sp.canTotal) return ctx.setSaid(`Only ${num(sp.canTotal)} can still go to stock in all. You typed ${num(total)}.`);
    if (await ctx.run(() => floorStock(d.person.id, step.id, lots, date, key.current, note))) onSaved({ pipeId: pipe.id, key: key.current });
  };

  return (
    <Page>
      <Head onBack={onBack} lang="en" title="Stock received" sub={<><Code n={pipe.flow_number} sku={code} /> · Ready stock</>} />
      {sp.passed != null && <Box tone="plain">QC has passed <b>{num(sp.passed)}</b> · <b>{num(sp.canTotal ?? 0)}</b> can still go to stock</Box>}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <Label lang="en">How many · कितने</Label>
        <SizeBoxes boxes={boxes} value={val} onChange={(k, v) => { setVal(x => ({ ...x, [k]: v })); clear(); }} onEnter={save} />
        {!!sp.canTotal && sp.rows.length > 1 && <Ghost style={{ alignSelf: 'flex-start' }} onClick={all}>All {num(sp.canTotal)}</Ghost>}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 0.9fr) minmax(0, 1.1fr)', gap: 8 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          <Label lang="en" htmlFor="stock-date">Date</Label>
          <input id="stock-date" type="date" value={date} max={d.today} onChange={e => { setDate(e.target.value); clear(); }} style={dateField} />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          <Label lang="en" htmlFor="stock-note">Note</Label>
          <input id="stock-note" value={note} maxLength={300} placeholder="Rack, bundle no." onChange={e => setNote(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') void save(); }} style={field} />
        </div>
      </div>
      {sp.passed != null && <span style={soft}>You cannot add more than QC has passed.{none.length ? ` Size${none.length > 1 ? 's' : ''} ${none.join(', ')} ${none.length > 1 ? 'have' : 'has'} no whole set yet.` : ''}</span>}
      {total > 0 && <Box tone="plain">{num(total)} pcs of {code}{sizes ? ` · ${sizes}` : ''}{note.trim() ? ` · ${note.trim()}` : ''} · {day(date, 'en')}</Box>}
      {ctx.said && <Box tone="err">{ctx.said}</Box>}
      <div style={{ marginTop: 'auto' }}><Primary onClick={save} busy={ctx.busy}>{ctx.busy ? 'Saving…' : '+ Add to ready stock'}</Primary></div>
    </Page>
  );
}
