// Bulk Pay when the customer pays less than the bills add up to (owner,
// 7 Dec 2026: "I don't wish to write off — show ₹30 on the last bill as
// pending and the status as partial paid"). Nothing is forgiven: the bills are
// paid oldest first as far as the money (and any return credit) reaches, and
// what is short stays due on the newest one. pay_challan_batch does the real
// work with the same rule; this file only says beforehand which bill will
// keep a balance, and reads the answer afterwards.

const rs = (v: number) => '₹' + v.toLocaleString('en-IN', { maximumFractionDigits: 2 });
const r2 = (v: number) => Math.round(v * 100) / 100;

export interface PendingBill { number: number; pending: number; /** No money reached it: it stays as it is. */ untouched: boolean }

/** The bills that keep a balance when `money` (received + return credit) is spread oldest bill first. */
export function pendingAfter(bills: { challan_number: number; total: number | string; amount_paid?: number | string | null }[], money: number): PendingBill[] {
  let left = Math.max(0, r2(money));
  const out: PendingBill[] = [];
  for (const b of [...bills].sort((a, c) => a.challan_number - c.challan_number)) {
    const due = r2(Number(b.total) - Number(b.amount_paid || 0));
    if (due <= 0) continue;
    const got = Math.min(due, left);
    left = r2(left - got);
    if (due - got > 0.009) out.push({ number: b.challan_number, pending: r2(due - got), untouched: got <= 0.009 });
  }
  return out;
}

/** "#105 ₹30" for one bill, "#105 ₹30, #106 ₹500" for a few, "+2 more" past three. */
export const pendingList = (list: PendingBill[]): string =>
  list.slice(0, 3).map(b => `#${b.number} ${rs(b.pending)}`).join(', ') + (list.length > 3 ? ` +${list.length - 3} more` : '');

export interface PayRow { challan_id: string; challan_number?: number; paid?: number; pending?: number; untouched?: boolean; skipped?: string; is_return?: boolean }

/** What pay_challan_batch did, sorted into what the screen says about it. */
export function readPayRows(rows: PayRow[]) {
  const sales = rows.filter(r => !r.is_return);
  const pending: PendingBill[] = sales.filter(r => !r.skipped && Number(r.pending || 0) > 0.009)
    .map(r => ({ number: Number(r.challan_number), pending: Number(r.pending), untouched: !!r.untouched }));
  return {
    /** Ids that received money or credit (fully or partly paid). */
    touched: sales.filter(r => !r.skipped && !r.untouched).map(r => r.challan_id),
    full: sales.filter(r => !r.skipped && !r.untouched && !(Number(r.pending || 0) > 0.009)).map(r => Number(r.challan_number)),
    pending,
    pendingTotal: r2(pending.reduce((s, b) => s + b.pending, 0)),
    skipped: sales.filter(r => r.skipped).map(r => ({ challan_number: r.challan_number, reason: String(r.skipped) })),
    settled: rows.filter(r => r.is_return).length,
  };
}
