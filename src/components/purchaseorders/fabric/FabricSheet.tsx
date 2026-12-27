// The drill-down sheet of the fabric analysis (one fabric, or one supplier):
// a view, so a tap on the dark area closes it, as do × and the phone's Back.
// A bottom sheet on phones (modal-inner), wider than a form on a computer.
import { createPortal } from 'react-dom';
import { T, S } from '../../../lib/theme';
import { useModalLock } from '../../../hooks/useModalLock';
import { useBackClose } from '../../../hooks/useBackClose';

export default function FabricSheet({ title, sub, onClose, children }: { title: string; sub: string; onClose: () => void; children: React.ReactNode }) {
  useModalLock(true);
  useBackClose(true, onClose);
  return createPortal(
    <div style={S.modalOverlay} onClick={onClose}>
      <div className="modal-inner" role="dialog" aria-modal="true" aria-label={title} onClick={e => e.stopPropagation()}
        style={{ ...S.modalBox, width: 760 }}>
        <div style={{ ...S.modalHead, position: 'sticky', top: 0, zIndex: 2, background: S.modalBox.background, gap: 10 }}>
          <div style={{ minWidth: 0 }}>
            <h2 style={{ ...S.modalTitle, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{title}</h2>
            <div style={{ fontSize: 11, color: T.tx3, marginTop: 2 }}>{sub}</div>
          </div>
          <button type="button" aria-label="Close" onClick={onClose} style={{ ...S.modalClose, width: 44, height: 44 }}>&#215;</button>
        </div>
        <div style={{ padding: '14px 18px 22px', display: 'flex', flexDirection: 'column', gap: 18 }}>{children}</div>
      </div>
    </div>,
    document.body,
  );
}

/** A labelled block inside the sheet. */
export const Block = ({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) => (
  <section>
    <div style={{ fontSize: 10, fontWeight: 600, color: T.tx3, textTransform: 'uppercase', letterSpacing: '0.08em' }}>{label}</div>
    {hint && <div style={{ fontSize: 11, color: T.tx3, margin: '2px 0 0' }}>{hint}</div>}
    <div style={{ marginTop: 8 }}>{children}</div>
  </section>
);

/** The small figures across the top of a sheet: four on a computer, two a row on a phone. */
export const Stats = ({ items }: { items: { label: string; value: string; sub?: string }[] }) => (
  <div className="po-stats" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 8 }}>
    {items.map(i => (
      <div key={i.label} style={{ background: 'rgba(255,255,255,0.02)', border: `1px solid ${T.bd}`, borderRadius: T.rLg, padding: '10px 12px', minWidth: 0 }}>
        <div style={{ fontSize: 10, fontWeight: 600, color: T.tx3, textTransform: 'uppercase', letterSpacing: '0.08em' }}>{i.label}</div>
        <div style={{ fontFamily: T.sora, fontSize: 18, fontWeight: 800, color: T.tx, marginTop: 4, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{i.value}</div>
        {i.sub && <div style={{ fontSize: 11, color: T.tx3, marginTop: 2, lineHeight: 1.4 }}>{i.sub}</div>}
      </div>
    ))}
  </div>
);
