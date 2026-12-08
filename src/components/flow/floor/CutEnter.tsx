// "जो काटा वह लिखें" (canvas board "Cutting 2"): which piece, how many of
// each size, and the date. A piece or size that is fully cut is shown but
// closed, so a number cannot land on the wrong one; the count itself is his —
// fewer or more than planned, as it really was. Saving fills the cutting
// card on the pipeline screen and the waiting tailor's screen by itself.
import { useRef, useState } from 'react';
import { floorCut, newKey, type Lot } from './floorApi';
import type { Ctx } from './FloorApp';
import type { CutLine, CutView } from './floorModel';
import { count, day, num, piece } from './floorWords';
import { Box, Code, Ghost, Head, Label, Page, Primary, SizeBoxes, chip, dateField, soft, type SizeBox } from './floorUi';

/** Which save the "सेव हो गया" screen is about: it reads what was written from the fresh picture, by the save's key. */
export interface CutDone { pipeId: string; stepId: string; key: string }

const isOpen = (l: CutLine) => l.planned == null || l.left > 0;

export default function CutEnter({ ctx, view, onBack, onSaved }: { ctx: Ctx; view: CutView; onBack: () => void; onSaved: (s: CutDone) => void }) {
  const { d } = ctx, { pipe, step, lines } = view;
  const open = lines.filter(isOpen);
  // Every piece is cut to its number but the step is still open: nothing is closed, he may write more.
  const free = open.length === 0;
  const only = lines.length > 1 && open.length === 1 ? open[0].component : null;
  const [comp, setComp] = useState<string | null>(lines.length === 1 ? lines[0].component : only);
  const [val, setVal] = useState<Record<string, string>>({});
  const [date, setDate] = useState(d.today);
  const key = useRef(newKey());
  const line = lines.find(l => l.component === comp) ?? null;

  const boxes: SizeBox[] = (line?.rows ?? []).map(r => {
    const full = !free && r.planned != null && r.left === 0;
    return { key: r.size, label: r.size || 'पीस', hint: full ? 'सब कट गए' : r.planned != null && r.left > 0 ? `${num(r.left)} बाकी` : '', fixed: full ? r.done : undefined, good: full };
  });
  const lots: Lot[] = boxes.filter(b => b.fixed == null).map(b => ({ size: b.key || null, qty: Number(val[b.key] || 0) })).filter(l => l.qty > 0);
  const total = lots.reduce((t, l) => t + l.qty, 0);
  const sizes = !lots.some(l => l.size) ? '' : lots.length > 1 ? lots.map(l => `${l.size ?? '—'} ${num(l.qty)}`).join(' · ') : String(lots[0].size);
  const leftRows = (line?.rows ?? []).filter(r => r.left > 0), leftSum = leftRows.reduce((t, r) => t + r.left, 0);
  // More than the plan is allowed (as it really was) — but said before saving, because the floor cannot take it back.
  const over = free ? 0 : (line?.rows ?? []).reduce((t, r) => t + (r.planned == null ? 0 : Math.max(0, Number(val[r.size] || 0) - r.left)), 0);

  const pick = (c: string) => { setComp(c); setVal({}); ctx.setSaid(''); };
  const save = async () => {
    if (comp == null) { ctx.setSaid('पहले चुनें कि कौन सा पीस काटा।'); return; }
    if (!total) { ctx.setSaid('कितने काटे, यह लिखें।'); return; }
    if (!date || date > d.today) { ctx.setSaid('तारीख़ आज की या पहले की ही चलेगी।'); return; }
    if (await ctx.run(() => floorCut(d.person.id, step.id, comp || null, lots, date, key.current))) onSaved({ pipeId: pipe.id, stepId: step.id, key: key.current });
  };

  return (
    <Page>
      <Head onBack={onBack} lang="hi" title="जो काटा वह लिखें" sub={<><Code n={pipe.flow_number} sku={pipe.sku || pipe.title} /> · कटिंग</>} />
      {lines.length > 1 && <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <Label lang="hi">कौन सा पीस</Label>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {lines.map(l => {
            const off = !free && !isOpen(l);
            return (
              <button key={l.component} type="button" disabled={off} aria-pressed={comp === l.component} onClick={() => pick(l.component)} style={chip(comp === l.component, off)}>
                {piece(l.component, 'hi')} · {off ? 'सब कट गए' : l.planned != null && l.left > 0 ? `${num(l.left)} बाकी` : `${num(l.done)} कट गए`}
              </button>
            );
          })}
        </div>
        {only != null && <span style={soft}>सिर्फ़ {piece(only, 'hi')} काटना बाकी है, इसलिए वही चुना गया है।</span>}
        {comp == null && <span style={soft}>जो पीस काटा उसे दबाएँ, फिर गिनती लिखें।</span>}
      </div>}
      {line && <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <Label lang="hi">कितने काटे{lines.length === 1 && line.component ? ` · ${piece(line.component, 'hi')}` : ''}</Label>
        <SizeBoxes boxes={boxes} value={val} onChange={(k, v) => { setVal(x => ({ ...x, [k]: v })); ctx.setSaid(''); }} onEnter={save} />
        {leftSum > 0 && <Ghost style={{ alignSelf: 'flex-start' }} onClick={() => { setVal(Object.fromEntries(leftRows.map(r => [r.size, String(r.left)]))); ctx.setSaid(''); }}>बाकी सभी {num(leftSum)}</Ghost>}
      </div>}
      {free && <Box tone="plain">तय गिनती पूरी कट चुकी है। इससे ज़्यादा काटे हों तो यहाँ लिखें।</Box>}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
        <Label lang="hi" htmlFor="cut-date">तारीख़</Label>
        <input id="cut-date" type="date" value={date} max={d.today} onChange={e => { setDate(e.target.value); ctx.setSaid(''); }} style={dateField} />
      </div>
      <span style={soft}>जितने सच में काटे उतने ही लिखें, चाहे तय गिनती से कम हों या ज़्यादा। तारीख़ आज की या पहले की ही चलेगी।</span>
      {total > 0 && comp != null && <Box tone="plain">{count(total, comp, 'hi')}{sizes ? ` · ${sizes}` : ''} · {d.person.name} ने काटे · {day(date, 'hi')}</Box>}
      {over > 0 && <Box tone="warn">यह तय गिनती से {num(over)} ज़्यादा है। सच में इतने काटे हों तभी सेव करें — सेव होने के बाद इसे सिर्फ़ एडमिन बदल सकता है।</Box>}
      {ctx.said && <Box tone="err">{ctx.said}</Box>}
      <div style={{ marginTop: 'auto' }}>
        <Primary onClick={save} busy={ctx.busy}>{ctx.busy ? 'सेव हो रहा है…' : total > 0 ? `${num(total)} कटे पीस सेव करें` : 'सेव करें'}</Primary>
      </div>
    </Page>
  );
}
