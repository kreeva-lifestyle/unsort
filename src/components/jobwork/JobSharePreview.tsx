// The full-screen preview before a jobwork statement is shared or printed
// (owner, 17 Dec: "Preview window just like cash challan in PO and JW"): the
// same frame as Cash Challan's Print Preview and the PO preview — the title,
// the statement exactly as it will be sent, then Close · Print · Share. Share
// sends the image already built, straight from the tap (nothing slow before
// it, or the phone drops the share sheet). Device Back closes it.
import { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { T, S } from '../../lib/theme';
import { escHtml } from '../../lib/escape';
import { printOrQueue } from '../../lib/printQueue';
import { useModalLock } from '../../hooks/useModalLock';
import { useBackClose } from '../../hooks/useBackClose';
import { sendImage, type ShareImage } from './jobworkShare';

export default function JobSharePreview({ img, onClose, addToast }: {
  img: ShareImage;
  onClose: () => void;
  addToast: (m: string, t?: string) => void;
}) {
  useModalLock(true);
  useBackClose(true, onClose);
  const [sharing, setSharing] = useState(false);
  const frameRef = useRef<HTMLIFrameElement | null>(null);
  // An A4 page holding the image: what the preview shows and what Print sends.
  const html = useMemo(() => `<!doctype html><html><head><meta charset="utf-8"><title>${escHtml(img.label)}</title>`
    + '<style>@page{size:A4;margin:8mm}html,body{margin:0;background:#fff}img{display:block;width:100%;max-width:900px;height:auto;margin:0 auto}</style>'
    + `</head><body><img src="${escHtml(img.page)}" alt="${escHtml(img.label)}"></body></html>`, [img]);
  const share = () => {
    if (sharing) return;
    setSharing(true);
    sendImage(img, addToast).finally(() => setSharing(false));
  };
  const bar = (extra: React.CSSProperties): React.CSSProperties => ({ padding: '10px 16px', background: 'rgba(8,11,20,.95)', ...extra });
  const btn: React.CSSProperties = { flex: 1, maxWidth: 160, minHeight: 44, fontSize: 13 };

  // A tap here must never reach a window underneath (Share pending closes on an outside tap).
  return createPortal(
    <div onClick={e => e.stopPropagation()} style={{ position: 'fixed', inset: 0, zIndex: 10000, background: T.bg, display: 'flex', flexDirection: 'column', overscrollBehavior: 'contain' }}>
      <div style={bar({ paddingTop: 'max(12px, env(safe-area-inset-top))', display: 'flex', alignItems: 'center', gap: 12, borderBottom: '1px solid rgba(255,255,255,.08)', backdropFilter: 'blur(20px)', WebkitBackdropFilter: 'blur(20px)' })}>
        <span style={{ fontSize: 13, fontWeight: 600, color: T.tx, fontFamily: T.sora, flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{img.label}</span>
        <button type="button" onClick={onClose} aria-label="Close" style={{ width: 36, height: 36, flexShrink: 0, borderRadius: 8, border: '1px solid rgba(255,255,255,.08)', background: 'rgba(255,255,255,.04)', color: T.tx2, cursor: 'pointer', fontSize: 18, lineHeight: 1 }}>&times;</button>
      </div>
      <iframe ref={frameRef} srcDoc={html} title={`${img.label} — preview`} style={{ flex: 1, border: 'none', width: '100%', background: '#fff' }} />
      <div style={bar({ paddingBottom: 'max(10px, env(safe-area-inset-bottom))', borderTop: '1px solid rgba(255,255,255,.08)', display: 'flex', gap: 8, justifyContent: 'center' })}>
        <button type="button" onClick={onClose} style={{ ...S.btnGhost, ...btn }}>Close</button>
        <button type="button" onClick={() => printOrQueue('document', html, 'A4', img.title, undefined, addToast, frameRef.current)}
          style={{ ...S.btnGhost, ...btn, border: `1px solid ${T.ac3}`, background: T.ac3, color: T.ac2, fontWeight: 600 }}>Print</button>
        <button type="button" onClick={share} style={{ ...S.btnPrimary, ...btn, opacity: sharing ? 0.5 : 1, pointerEvents: sharing ? 'none' : 'auto' }}>{sharing ? 'Sharing…' : 'Share'}</button>
      </div>
    </div>, document.body);
}
