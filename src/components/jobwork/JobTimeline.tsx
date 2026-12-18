// Everything that happened on a job, oldest first: send-outs, receipts and
// payments, each dated, with who keyed it in and when (the date on the left
// is the business date; a backdated receipt still shows the day it was
// entered). Admin/manager can delete a wrong entry (confirmed, audited
// server-side); the job's own guard refuses it once closed.
import { T } from '../../lib/theme';
import { timeline, linesText, shortDate, fmtWhen, inr, qty, qu, PAY_MODE_LABELS, type JobDetail, type TimelineRow } from './jobworkModel';
import { subsText } from './jobworkSubsBack';

export default function JobTimeline({ detail, names, canFix, onDelete }: {
  detail: JobDetail;
  /** profile id → name, for the rows' created_by. */
  names: Record<string, string>;
  canFix: boolean;
  onDelete: (row: TimelineRow) => void;
}) {
  const rows = timeline(detail);
  if (!rows.length) return <div style={{ fontSize: 11, color: T.tx3, padding: '6px 0' }}>Nothing sent or received yet — start with <b>Send out</b>.</div>;
  return (
    <div>
      {rows.map((r, i) => {
        const tone = r.kind === 'out' ? T.bl : r.kind === 'in' ? T.gr : T.ac2;
        let title = '', sub = '';
        if (r.kind === 'pay') {
          title = `Paid ${inr(r.pay.amount)}`;
          sub = [PAY_MODE_LABELS[r.pay.mode], r.pay.reference, r.pay.note].filter(Boolean).join(' · ');
        } else {
          const e = r.entry, mats = linesText(e.jobwork_entry_lines, detail.materials, r.kind === 'out'), u = detail.job.qty_unit;
          const q = (v: number) => (u === 'm' ? qu(v, u) : String(qty(v)));
          if (r.kind === 'out') {
            title = e.pcs_rework ? `Sent back ${qu(e.pcs_rework, u)} for rework` : mats ? 'Sent out' : 'Handed over to jobworker';
            sub = [mats, e.note].filter(Boolean).join(' · ');
          } else {
            const parts = [e.pcs_ok ? `${q(e.pcs_ok)} OK` : '', e.pcs_rejected ? `${q(e.pcs_rejected)} rejected` : ''].filter(Boolean), subs = subsText(e.subs);
            title = parts.length ? `Received ${parts.join(', ')}` : subs ? 'Sub-components received' : 'Material returned';
            sub = [e.challan_no && `Challan ${e.challan_no}`, subs, mats && (parts.length || subs ? `returned ${mats}` : mats), e.note].filter(Boolean).join(' · ');
          }
        }
        const by = r.kind === 'pay' ? r.pay.created_by : r.entry.created_by;
        const who = by ? names[by] : '';
        return (
          <div key={(r.kind === 'pay' ? r.pay.id : r.entry.id)} style={{ display: 'flex', gap: 12, alignItems: 'flex-start', padding: '10px 0', borderTop: i ? `1px solid ${T.bd}` : 'none' }}>
            <div style={{ width: 52, flexShrink: 0, fontSize: 11, color: T.tx3, fontFamily: T.mono, paddingTop: 1 }}>{shortDate(r.date)}</div>
            <span style={{ width: 8, height: 8, borderRadius: 999, background: tone, flexShrink: 0, marginTop: 5 }} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13, fontWeight: 600, color: T.tx }}>{title}</div>
              {sub && <div style={{ fontSize: 11, color: T.tx3, marginTop: 2, lineHeight: 1.5 }}>{sub}</div>}
              <div style={{ fontSize: 10, color: T.tx3, marginTop: 3, opacity: 0.85 }}>
                {who ? <>by <span style={{ color: T.tx2, fontWeight: 600 }}>{who}</span> · </> : ''}<span style={{ fontFamily: T.mono }}>{fmtWhen(r.at)}</span>
              </div>
            </div>
            {canFix && (r.kind === 'pay' || detail.job.status === 'open') && (
              <button type="button" onClick={() => onDelete(r)} aria-label="Delete entry" title="Delete this entry"
                style={{ background: 'none', border: 'none', color: T.tx3, fontSize: 16, width: 44, height: 36, cursor: 'pointer', flexShrink: 0 }}>&#215;</button>
            )}
          </div>
        );
      })}
    </div>
  );
}
