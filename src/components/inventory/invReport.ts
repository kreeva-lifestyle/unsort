// Inventory report (Print / PDF preview) and CSV export. One row per line with
// its Qty: a line holds that many identical pieces (owner, 29 Dec 2026:
// "Introduce qty"). Moved out of Inventory.tsx, which must not grow.
import { escHtml as esc, csvCell } from '../../lib/escape';
import { docTitle, fileDate } from '../../lib/exportName';

/** The row fields the report reads (the page's own rows carry more). */
export interface InvReportRow {
  id: string; batch_number?: string | null; serial_number?: string | null; size?: string | null; status?: string | null;
  location?: string | null; manufacturer?: string | null; quantity?: number | null; products?: { name?: string | null } | null;
}
type Parts = Record<string, string[]>;

/** Pieces on these lines: the sum of their quantities (a row without one counts 1). */
export const piecesOf = (rows: { quantity?: number | null }[]): number => rows.reduce((n, r) => n + (Number(r.quantity) || 1), 0);

export function inventoryReportHtml(rows: InvReportRow[], completed: boolean, missing: Parts, damaged: Parts): string {
  const body = rows.map(i => { const m = (missing[i.id] || []).join(', '); const d = (damaged[i.id] || []).join(', '); const issues = [m ? `Missing: ${m}` : '', d ? `Damaged: ${d}` : ''].filter(Boolean).join(' | '); return `<tr><td>${esc(i.serial_number || '—')}</td><td>${esc(i.products?.name || '—')}</td><td>${esc(i.size || '—')}</td><td>${Number(i.quantity) || 1}</td><td>${esc(i.location || '—')}</td><td>${esc(i.manufacturer || '—')}</td><td style="text-transform:capitalize">${esc(i.status)}</td><td style="font-size:9px;color:${m ? '#F59E0B' : d ? '#EF4444' : '#4A5568'}">${esc(issues || '—')}</td></tr>`; }).join('');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${docTitle('Inventory', completed ? 'Completed' : 'Active', fileDate())}</title><style>
      *{margin:0;padding:0;box-sizing:border-box}
      body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;background:#060810;color:#E2E8F0;padding:16px;padding-bottom:80px;-webkit-text-size-adjust:100%}
      .header{margin-bottom:16px}
      .brand{display:flex;align-items:center;gap:10px;margin-bottom:10px}
      .logo{width:28px;height:28px;border-radius:7px;background:linear-gradient(135deg,#6366F1,#38BDF8);display:flex;align-items:center;justify-content:center;font-weight:800;font-size:14px;color:#fff}
      .title{font-size:15px;font-weight:700;letter-spacing:-0.3px}
      .sub{font-size:10px;color:#6B7890;letter-spacing:0.5px}
      .meta{display:flex;gap:12px;font-size:10px;color:#8896B0;margin-top:8px}
      .meta span{padding:3px 8px;border-radius:4px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.06)}
      table{width:100%;border-collapse:collapse;margin-top:4px;border-radius:8px;overflow:hidden;border:1px solid rgba(255,255,255,.06)}
      th{background:rgba(255,255,255,.03);font-size:9px;font-weight:600;color:#6B7890;text-transform:uppercase;letter-spacing:0.8px;padding:10px 10px;text-align:left;border-bottom:1px solid rgba(255,255,255,.06)}
      td{padding:9px 10px;font-size:11px;color:#8896B0;border-bottom:1px solid rgba(255,255,255,.04)}
      tr:nth-child(even) td{background:rgba(255,255,255,.015)}
      .footer{text-align:center;font-size:8px;color:#4A5568;margin-top:16px;letter-spacing:1px;text-transform:uppercase}
      .no-print{display:none}
      @page{size:A4 landscape;margin:8mm}
      @media print{body{background:#fff;color:#222;padding:8mm}.no-print{display:none!important}th{background:#f5f5f5;color:#333}td{color:#444;border-color:#eee}.footer{color:#999}.brand .logo{print-color-adjust:exact;-webkit-print-color-adjust:exact}}
    </style></head><body>
    <div class="header">
      <div class="brand"><div class="logo">D</div><div><div class="title">Inventory Report</div><div class="sub">Arya Designs</div></div></div>
      <div class="meta"><span>${rows.length} items · ${piecesOf(rows)} pcs</span><span>${completed ? 'Completed' : 'Active'}</span><span>${new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}</span></div>
    </div>
    <table><thead><tr><th>SKU</th><th>Category</th><th>Size</th><th>Qty</th><th>Location</th><th>Manufacturer</th><th>Status</th><th>Issues</th></tr></thead>
    <tbody>${body}</tbody></table>
    <div class="footer">Powered by DailyOffice</div>
    </body></html>`;
}

export function inventoryCsv(rows: InvReportRow[], missing: Parts, damaged: Parts): string {
  return 'Batch,SKU,Category,Size,Qty,Status,Location,Missing,Damaged\n' + rows.map(i => [i.batch_number, i.serial_number, i.products?.name, i.size, Number(i.quantity) || 1, i.status, i.location,
    (missing[i.id] || []).join('; '), (damaged[i.id] || []).join('; ')].map(csvCell).join(',')).join('\n');
}
