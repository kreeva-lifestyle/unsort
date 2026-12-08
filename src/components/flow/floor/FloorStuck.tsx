// "अटक गए? एडमिन को बताएँ" — a tailor or the cutting master says his job is
// stuck (canvas boards "Tailor 6" / "Cutting 6"). He picks what the problem
// is and may add a note; the step turns Stuck on the pipeline screen with the
// reason and his name. Typed text is only kept by the button, so a tap on the
// dark area does not close the sheet — ×, रद्द करें and Back do.
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { T, S } from '../../../lib/theme';
import { useModalLock } from '../../../hooks/useModalLock';
import { useBackClose } from '../../../hooks/useBackClose';
import { floorStuck, type FloorPipe, type FloorStep } from './floorApi';
import type { Ctx } from './FloorApp';
import { Box, FONT, Label, Primary, chip, field } from './floorUi';

// [what the worker reads, what admin reads on the pipeline screen]
const WHY = {
  tailor: [['पीस कम हैं', 'Pieces are short'], ['धागा या सामान नहीं है', 'No thread or material'], ['मशीन ख़राब है', 'Machine is not working'], ['कुछ और', 'Something else']],
  cutting: [['कपड़ा कम है', 'Fabric is short'], ['ग़लत कपड़ा आया', 'Wrong fabric came'], ['साइज़ चार्ट नहीं है', 'No size chart'], ['कुछ और', 'Something else']],
} as const;

export default function FloorStuck({ ctx, pipe, step, what, onClose }: { ctx: Ctx; pipe: FloorPipe; step: FloorStep; what: string; onClose: () => void }) {
  const [why, setWhy] = useState('');
  const [note, setNote] = useState('');
  useModalLock();
  useBackClose(true, onClose);
  const list = WHY[ctx.d.person.kind === 'cutting' ? 'cutting' : 'tailor'];
  const send = async () => {
    if (!why) { ctx.setSaid('क्या दिक्कत है, यह चुनें।'); return; }
    if (await ctx.run(() => floorStuck(ctx.d.person.id, step.id, why, note))) onClose();
  };
  const close = () => { ctx.setSaid(''); onClose(); };
  return createPortal(
    <div style={{ ...S.modalOverlay, fontFamily: FONT }} lang="hi" onClick={e => e.stopPropagation()}>
      <div className="modal-inner" style={{ ...S.modalBox, width: 430 }}>
        <div style={S.modalHead}>
          <span style={{ ...S.modalTitle, fontFamily: 'inherit', fontSize: 16 }}>अटक गए? एडमिन को बताएँ</span>
          <button type="button" onClick={close} style={{ ...S.modalClose, minWidth: 44, minHeight: 44 }} aria-label="बंद करें">&#215;</button>
        </div>
        <div style={{ padding: '14px 18px 18px', display: 'flex', flexDirection: 'column', gap: 12, color: T.tx }}>
          <span style={{ fontSize: 13, lineHeight: 1.6, color: T.tx2 }}>
            <span style={{ fontFamily: T.mono, fontSize: 11, color: T.tx3 }}>F-{pipe.flow_number}</span> {pipe.sku || pipe.title} · {what}। इससे यह काम “अटका” दिखेगा। एडमिन को तुरंत पता चल जाएगा।
          </span>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <Label lang="hi">क्या दिक्कत है</Label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {list.map(([hi, en]) => <button key={en} type="button" aria-pressed={why === en} onClick={() => { setWhy(en); ctx.setSaid(''); }} style={chip(why === en)}>{hi}</button>)}
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <Label lang="hi" htmlFor="stuck-note">नोट</Label>
            <textarea id="stuck-note" value={note} maxLength={500} rows={2} onChange={e => setNote(e.target.value)} placeholder="जो बताना हो, यहाँ लिखें" style={{ ...field, height: 'auto', minHeight: 64, resize: 'vertical' }} />
          </div>
          {ctx.said && <Box tone="err">{ctx.said}</Box>}
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1.4fr)', gap: 8 }}>
            <button type="button" onClick={close} style={{ ...S.btnGhost, height: 48, fontSize: 15, fontFamily: 'inherit' }}>रद्द करें</button>
            <Primary onClick={send} busy={ctx.busy}>{ctx.busy ? 'भेज रहे हैं…' : 'एडमिन को बताएँ'}</Primary>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
