// The cash handover receipt (Cash Book → a handover → Print): who handed how
// much to whom, for which days, how the cash adds up, the reason for a
// difference, and both signatures — printed through printOrQueue. Moved out
// of CashBook.tsx unchanged when the Arya Designs logo went on the documents
// (owner, 1 Dec 2026): CashBook.tsx is over the size limit and is split
// whenever a change lands there. Every interpolated value goes through
// escHtml.
import { escHtml as esc } from '../../lib/escape';
import { docTitle } from '../../lib/exportName';
import { logoHtml } from '../../lib/brandLogo';
import type { CashHandover } from '../../types/database';

/** The cash-flow snapshot saved with a handover — the part of CashBook's Breakdown the receipt prints. */
interface ReceiptBreakdown { opening: number; cashSales: number; cashReturns: number; expenses: number; previousHandovers: number; available: number }
export type ReceiptHandover = Omit<CashHandover, 'breakdown'> & { breakdown: ReceiptBreakdown | null };

/** The receipt as a whole HTML page; `no` is the handover's number as shown everywhere (HO-0012). */
export function handoverReceiptHtml(h: ReceiptHandover, no: string): string {
  const b = h.breakdown;
  let html = `<html><head><meta charset="utf-8"><title>${docTitle('Cash-Handover', no, h.date)}</title><style>
      body{font-family:Arial,sans-serif;padding:24px;max-width:600px;margin:auto;color:#222}
      h2{margin:0;text-align:center}
      .header{text-align:center;margin-bottom:20px;border-bottom:2px solid #333;padding-bottom:14px}
      .meta{display:grid;grid-template-columns:1fr 1fr;gap:10px;font-size:13px;margin:14px 0}
      .meta div{padding:4px 0}
      .meta strong{color:#666;font-weight:600;display:block;font-size:11px;text-transform:uppercase;letter-spacing:1px}
      table{width:100%;border-collapse:collapse;margin:16px 0}
      th,td{padding:8px 12px;text-align:left;font-size:13px;border-bottom:1px solid #eee}
      th{background:#f8f8f8;font-weight:600}
      .right{text-align:right;font-family:monospace}
      .total-row{font-weight:700;font-size:14px;border-top:2px solid #333;background:#fffbe6}
      .status{display:inline-block;padding:3px 10px;border-radius:4px;font-size:11px;font-weight:700;text-transform:uppercase}
      .signed{background:#d4edda;color:#155724}
      .pending{background:#fff3cd;color:#856404}
      .reason{background:#fff3cd;border:1px solid #ffeaa7;padding:10px 12px;border-radius:6px;margin:14px 0;font-size:12px}
      .signature{margin-top:30px;display:grid;grid-template-columns:1fr 1fr;gap:30px}
      .sig-box{border-top:1px solid #333;padding-top:6px;text-align:center;font-size:11px;color:#666}
      .receipt-no{font-family:monospace;color:#666;font-size:12px}
      @media print{@page{margin:10mm}}
    </style></head><body>`;
  const receiptDate = h.created_at ? new Date(h.created_at).toLocaleDateString('en-IN') : '—';
  const periodFromStr = h.period_from ? new Date(h.period_from).toLocaleDateString('en-IN') : '-';
  const periodToStr = h.period_to ? new Date(h.period_to).toLocaleDateString('en-IN') : '-';
  html += `<div class="header">${logoHtml(56, true)}<p style="margin:6px 0;color:#666;font-size:13px">CASH HANDOVER RECEIPT</p><p class="receipt-no">${no} | ${receiptDate}</p><p style="margin:8px 0 0;font-size:13px;font-weight:600;color:#222">Period: ${periodFromStr} &rarr; ${periodToStr}</p></div>`;
  html += `<div class="meta">
      <div><strong>From</strong>${esc(h.from_user_name)}</div>
      <div><strong>To</strong>${esc(h.to_user_name)}</div>
      <div><strong>Period Covered</strong>${periodFromStr} to ${periodToStr}</div>
      <div><strong>Status</strong><span class="status ${h.status === 'confirmed' ? 'signed' : 'pending'}">${h.status === 'confirmed' ? '✓ Signed' : h.status === 'disputed' ? '✕ Rejected' : h.status === 'cancelled' ? 'Cancelled' : 'Pending'}</span></div>
    </div>`;
  if (b) {
    html += `<table><thead><tr><th>Cash Flow</th><th class="right">Amount (₹)</th></tr></thead><tbody>
        <tr><td>Opening Balance</td><td class="right">${b.opening.toFixed(2)}</td></tr>
        <tr><td>+ Cash Sales</td><td class="right">+${b.cashSales.toFixed(2)}</td></tr>
        <tr><td>− Cash Returns</td><td class="right">−${b.cashReturns.toFixed(2)}</td></tr>
        <tr><td>− Cash Expenses</td><td class="right">−${b.expenses.toFixed(2)}</td></tr>
        <tr><td>− Previous Handovers</td><td class="right">−${b.previousHandovers.toFixed(2)}</td></tr>
        <tr class="total-row"><td>= Available Cash</td><td class="right">${b.available.toFixed(2)}</td></tr>
        <tr class="total-row"><td>HANDED OVER</td><td class="right">${Number(h.amount).toFixed(2)}</td></tr>
      </tbody></table>`;
  } else {
    html += `<p style="text-align:center;font-size:18px;font-weight:700;padding:14px;background:#fffbe6;border-radius:6px">Amount Handed: ₹${Number(h.amount).toFixed(2)}</p>`;
  }
  if (h.reason) html += `<div class="reason"><strong>Reason for amount difference:</strong><br/>${esc(h.reason)}</div>`;
  if (h.notes) html += `<p style="font-size:12px;color:#555"><strong>Notes:</strong> ${esc(h.notes)}</p>`;
  if (h.status === 'confirmed' && h.confirmed_at) {
    html += `<p style="text-align:center;color:#155724;font-size:12px;margin-top:20px">✓ Digitally signed by ${esc(h.to_user_name)} on ${new Date(h.confirmed_at).toLocaleString('en-IN')}</p>`;
  }
  html += `<div class="signature">
      <div class="sig-box">${esc(h.from_user_name)}<br/><span style="font-size:10px">Sender Signature</span></div>
      <div class="sig-box">${esc(h.to_user_name)}<br/><span style="font-size:10px">Recipient Signature${h.status === 'confirmed' ? ' (Digitally Signed)' : ''}</span></div>
    </div>`;
  html += `<p style="text-align:center;color:#999;font-size:9px;margin-top:30px;letter-spacing:1px;text-transform:uppercase">Powered by DailyOffice</p>`;
  html += `</body></html>`;
  return html;
}
