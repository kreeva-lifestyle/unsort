// "QC में आया" — count the good pieces (canvas board "QC 2"). Who gave them,
// which piece, how many of each size are good. A tailor with open work can
// hand in only the job he is on, so his name fills the design and the piece
// by itself and each size box shows how many he still holds; anyone else (a
// job worker, the store) is taken as typed. Opened without a name ("कोई और"):
// once the design and the piece are chosen and one tailor alone holds that
// piece, his name fills in by itself (owner, 9 Dec 2026) — typing a name
// always wins. The server checks it all again.
import { useRef, useState } from 'react';
import { floorQc, newKey, type Lot } from './floorApi';
import type { Ctx } from './FloorApp';
import { lc, sizeOrder } from './floorModel';
import { held, holders, partsOf, qcPipes } from './floorQcModel';
import { count, day, num, piece, refusal } from './floorWords';
import { Box, Code, Head, Label, Page, Primary, SizeBoxes, chip, dateField, field, soft, type SizeBox } from './floorUi';

/** Where the count starts from: a tailor's card, a store piece, or nothing ("कोई और"). */
export interface QcTarget { pipeId?: string; giver?: string; comps?: string[] }
/** Which save the "सेव हो गया" screen is about (it reads what was written by the save's key), and whose card it filled. */
export interface QcDone { pipeId: string; key: string; giver: string; tailor: boolean; job: string }

export default function QcCount({ ctx, target, onBack, onSaved }: { ctx: Ctx; target: QcTarget; onBack: () => void; onSaved: (s: QcDone) => void }) {
  const { d } = ctx, pipes = qcPipes(d);
  const [giver, setGiver] = useState(target.giver ?? '');
  const [pipeId, setPipeId] = useState<string | null>(target.pipeId ?? (pipes.length === 1 ? pipes[0].pipe.id : null));
  const [picked, setPicked] = useState<string[]>(target.comps ?? []);
  const [val, setVal] = useState<Record<string, string>>({});
  const [date, setDate] = useState(d.today);
  const [note, setNote] = useState('');
  const key = useRef(newKey());
  const [typed, setTyped] = useState(false);   // a name typed here is never replaced

  const lone = !typed && !giver && pipeId && picked.length ? holders(d).filter(h => h.pipe.id === pipeId && (!h.job.component || picked.includes(h.job.component))) : [];
  const who = lone.length === 1 ? lone[0].job.who : giver;
  const holder = holders(d).find(h => h.job.who_key === lc(who)) ?? null;
  const q = pipes.find(x => x.pipe.id === (holder ? holder.pipe.id : pipeId)) ?? null;
  const fixed = holder?.job.component || '';
  const parts = q ? partsOf(q.pipe, q.step) : [], shown = fixed && !parts.includes(fixed) ? [fixed, ...parts] : parts;
  const comps = fixed ? [fixed] : picked.filter(c => parts.includes(c));
  const order = q ? sizeOrder(q.pipe, q.pipe.qc.map(r => r.size)) : [];

  // His cards size by size; a card without a size takes the design's other sizes (or one box in all).
  const hold = holder ? held(holder, comps) : [], sized = hold.filter(h => h.size), bare = hold.find(h => !h.size);
  const extra = bare ? order.filter(s => !sized.some(h => h.size === s)) : [], bareKeys = bare ? (extra.length ? extra : ['']) : [];
  const box = (h: (typeof hold)[number], key: string, label: string): SizeBox =>
    ({ key, label, hint: h.full ? 'सब आ गए' : h.left != null ? `${num(h.left)} उनके पास` : '', fixed: h.full ? h.done : undefined, good: h.full });
  const boxes: SizeBox[] = !q ? [] : holder
    ? [...sized.map(h => box(h, h.size, h.size)), ...(bare ? (extra.length ? extra.map(s => ({ key: s, label: s, hint: '' })) : [box(bare, '', 'पीस')]) : [])]
    : [...order.map(s => ({ key: s, label: s, hint: '' })), { key: '', label: order.length ? 'बिना साइज़' : 'पीस', hint: '' }];
  const lots: Lot[] = boxes.filter(b => b.fixed == null).map(b => ({ size: b.key || null, qty: Number(val[b.key] || 0) })).filter(l => l.qty > 0);
  const total = lots.reduce((t, l) => t + l.qty, 0);
  const sizes = !lots.some(l => l.size) ? '' : lots.length > 1 ? lots.map(l => `${l.size ?? 'बिना साइज़'} ${num(l.qty)}`).join(' · ') : String(lots[0].size);
  const what = comps.map(c => count(total, c, 'hi')).join(' + ');
  const fits = sized.every(h => h.left == null || Number(val[h.size] || 0) <= h.left) && (!bare || bare.left == null || bareKeys.reduce((t, k) => t + Number(val[k] || 0), 0) <= bare.left);
  const holds = holder && fits && hold.every(h => h.left != null) ? hold.reduce((t, h) => t + (h.left ?? 0), 0) : null;
  const name = who.trim();

  const clear = () => ctx.setSaid('');
  const save = async () => {
    if (!name) return ctx.setSaid(refusal('giver', {}, 'hi'));
    if (!q) return ctx.setSaid('कौन सा डिज़ाइन है, यह चुनें।');
    if (!comps.length) return ctx.setSaid(refusal('component', {}, 'hi'));
    if (!total) return ctx.setSaid('कितने सही हैं, यह लिखें।');
    if (!date || date > d.today) return ctx.setSaid(refusal('future_date', {}, 'hi'));
    if (holder) { // the server's own check, said before the round trip
      for (const h of sized) { const typed = Number(val[h.size] || 0); if (h.left != null && typed > h.left) return ctx.setSaid(refusal('over_card', { name: holder.job.who, size: h.size, have: h.left, typed }, 'hi')); }
      const typed = bareKeys.reduce((t, k) => t + Number(val[k] || 0), 0);
      if (bare && bare.left != null && typed > bare.left) return ctx.setSaid(refusal('over_card', { name: holder.job.who, size: '', have: bare.left, typed }, 'hi'));
    }
    if (await ctx.run(() => floorQc(d.person.id, q.step.id, name, comps, lots, date, key.current, note)))
      onSaved({ pipeId: q.pipe.id, key: key.current, giver: holder?.job.who ?? name, tailor: !!holder, job: fixed });
  };

  return (
    <Page>
      <Head onBack={onBack} lang="hi" title="QC में आया" sub={q ? <><Code n={q.pipe.flow_number} sku={q.pipe.sku || q.pipe.title} /> · QC जाँच</> : 'QC जाँच'} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
        <Label lang="hi" htmlFor="qc-giver">किसने दिया · दर्ज़ी या जॉब वर्कर</Label>
        <input id="qc-giver" list="qc-givers" value={who} maxLength={60} autoComplete="off" placeholder="नाम लिखें" onChange={e => { setGiver(e.target.value); setTyped(true); setVal({}); clear(); }} style={field} />
        <datalist id="qc-givers">{d.tailors.map(n => <option key={n} value={n} />)}</datalist>
        {holder && <span style={soft}>{lone.length === 1 ? `अपने आप भरा गया: यह पीस सिर्फ़ ${holder.job.who} के पास है।` : d.jobs.filter(j => j.who_key === holder.job.who_key).length === 1
          ? `अपने आप भरा गया: ${holder.job.who} के पास यही एक काम है।` : `${holder.job.who} अभी इसी काम पर हैं। उनका अगला काम इसके बाद खुलेगा।`}</span>}
      </div>
      {!holder && !target.pipeId && pipes.length > 1 && <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <Label lang="hi">कौन सा डिज़ाइन</Label>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {pipes.map(x => <button key={x.pipe.id} type="button" aria-pressed={pipeId === x.pipe.id} onClick={() => { setPipeId(x.pipe.id); setPicked([]); setVal({}); clear(); }} style={chip(pipeId === x.pipe.id)}>F-{x.pipe.flow_number} {x.pipe.sku || x.pipe.title}</button>)}
        </div>
      </div>}
      {q && <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <Label lang="hi">क्या आया</Label>
        {shown.length === 0 && <Box tone="warn">इस डिज़ाइन के पीस अभी तय नहीं हैं। एडमिन को बताएँ कि पाइपलाइन की QC में सेट के पीस जोड़ें।</Box>}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {shown.map(c => {
            const off = !!fixed && c !== fixed;
            return <button key={c} type="button" disabled={off} aria-pressed={comps.includes(c)} style={chip(comps.includes(c), off)}
              onClick={() => { setPicked(p => p.includes(c) ? p.filter(x => x !== c) : [...p, c]); clear(); }}>{piece(c, 'hi')}</button>;
          })}
        </div>
        {!fixed && shown.length > 1 && <span style={soft}>एक साथ आए हों तो एक से ज़्यादा चुनें।</span>}
      </div>}
      {q && <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <Label lang="hi">कितने सही हैं</Label>
        <SizeBoxes boxes={boxes} value={val} onChange={(k, v) => { setVal(x => ({ ...x, [k]: v })); clear(); }} onEnter={save} />
        {bare && extra.length > 0 && bare.left != null && <span style={soft}>इन साइज़ में कुल {num(bare.left)} उनके पास हैं।</span>}
      </div>}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 0.9fr) minmax(0, 1.1fr)', gap: 8 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          <Label lang="hi" htmlFor="qc-date">तारीख़</Label>
          <input id="qc-date" type="date" value={date} max={d.today} onChange={e => { setDate(e.target.value); clear(); }} style={dateField} />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          <Label lang="hi" htmlFor="qc-note">नोट</Label>
          <input id="qc-note" value={note} maxLength={300} placeholder="ख़राबी, बंडल नंबर" onChange={e => setNote(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') void save(); }} style={field} />
        </div>
      </div>
      <span style={soft}>सिर्फ़ सही पीस गिनें। जिस पीस में सुधार चाहिए वह {name || 'देने वाले'} को वापस जाएगा और उन्हीं के नाम रहेगा।</span>
      {total > 0 && comps.length > 0 && name && <Box tone="plain">{name} से {what}{sizes ? ` · ${sizes}` : ''} सही{holds != null && comps.length === 1 ? ` · ${num(Math.max(0, holds - total))} उनके पास बाकी` : ''} · {day(date, 'hi')}</Box>}
      {ctx.said && <Box tone="err">{ctx.said}</Box>}
      <div style={{ marginTop: 'auto' }}>
        <Primary onClick={save} busy={ctx.busy}>{ctx.busy ? 'सेव हो रहा है…' : total > 0 && comps.length ? `+ ${what} जमा करें` : 'जमा करें'}</Primary>
      </div>
    </Page>
  );
}
