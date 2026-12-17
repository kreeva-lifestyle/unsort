// Myntra File Convertor: the whole conversion. Reads the new file, converts every order, picks the
// settlement month, and writes PG FORWARD_<MONTH>.xlsx and PG REVERSE_<MONTH>.xlsx, each with exactly
// one sheet named like the file, in the old column order. Runs on the phone or computer; nothing is
// sent anywhere or saved. Notes say, in plain words, anything the owner should look at.
import { cn, dayKey, round, type Cell } from './myntraCells';
import { readMyntra, type Kind } from './myntraRead';
import { convertRow, type Ctx, type RowOut } from './myntraRules';
import { LAYOUT, dateHeads, settleMonth, type SettleMonth } from './myntraLayout';

export interface MyntraFile { kind: Kind; name: string; sheet: string; bytes: Uint8Array; orders: number; settled: number }
export interface MyntraResult { month: SettleMonth; files: MyntraFile[]; notes: string[] }

const TITLE: Record<Kind, string> = { fwd: 'PG FORWARD', rev: 'PG REVERSE' };
const WHAT: Record<Kind, string> = { fwd: 'sales', rev: 'returns' };
const rupees = (v: number) => `₹${round(v, 2).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const plural = (n: number, one: string, many: string) => `${n.toLocaleString('en-IN')} ${n === 1 ? one : many}`;

/** The cells of one old-file row; a date column holds the money settled on its day. */
function rowCells(o: RowOut, heads: string[], dayOf: Map<string, string>): Cell[] {
  const byDay = new Map<string, number>();
  o.settled.forEach(p => { if (p.day !== null) byDay.set(dayKey(p.day), (byDay.get(dayKey(p.day)) || 0) + p.amount); });
  return heads.map(h => {
    if (h.startsWith('SettlementOn')) return cn(0);
    const day = dayOf.get(h);
    return day ? cn(round(byDay.get(day) || 0, 5)) : o.cells[h] ?? null;
  });
}

async function writeBook(sheet: string, heads: string[], rows: Cell[][]): Promise<Uint8Array> {
  const XLSX = await import('xlsx');
  const ws: import('xlsx').WorkSheet = {};
  heads.forEach((h, c) => { ws[XLSX.utils.encode_cell({ r: 0, c })] = { t: 's', v: h }; });
  rows.forEach((cells, i) => cells.forEach((cell, c) => { if (cell) ws[XLSX.utils.encode_cell({ r: i + 1, c })] = { ...cell }; }));
  ws['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: rows.length, c: heads.length - 1 } });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheet);
  return new Uint8Array(XLSX.write(wb, { bookType: 'xlsx', type: 'array', compression: true, bookSST: true }) as ArrayBuffer);
}

export async function convertMyntra(bytes: Uint8Array): Promise<MyntraResult> {
  const sheets = await readMyntra(bytes);
  const notes: string[] = [];
  const done: { kind: Kind; sheet: string; out: RowOut[] }[] = [];
  for (const kind of ['fwd', 'rev'] as Kind[]) {
    const s = sheets[kind];
    if (!s) { notes.push(`The file has no ${kind === 'fwd' ? 'forward_settled' : 'reverse_settled'} sheet, so ${TITLE[kind]} is not made.`); continue; }
    const ctx: Ctx = { kind, bad: new Map(), badDate: new Map() };
    const out = s.rows.map(r => convertRow(r, ctx));
    done.push({ kind, sheet: s.sheet, out });
    if (s.skipped) notes.push(`${s.sheet}: ${plural(s.skipped, 'line', 'lines')} without an order number left out.`);
    ctx.bad.forEach((n, col) => notes.push(`${s.sheet}: ${plural(n, 'cell', 'cells')} in ${col} were not numbers and were read as 0.`));
    ctx.badDate.forEach((n, col) => notes.push(`${s.sheet}: ${plural(n, 'cell', 'cells')} in ${col} were not dates and were left empty.`));
    const ids = s.rows.map(r => String(r.order_release_id));
    const twice = ids.length - new Set(ids).size;
    if (twice) notes.push(`${s.sheet}: ${plural(twice, 'order number appears', 'order numbers appear')} more than once; every line is kept.`);
    const moved = out.filter(o => o.moved).length;
    if (moved) notes.push(`${plural(moved, WHAT[kind].slice(0, -1), WHAT[kind])}: Myntra shows the amount on one side (COD or prepaid) but the money came on the other. The payment columns follow the money, as your old files did.`);
    const extra = out.filter(o => o.extra).length;
    if (extra) notes.push(`${plural(extra, WHAT[kind].slice(0, -1), WHAT[kind])} ${extra === 1 ? 'carries' : 'carry'} a Myntra charge June never had (tech enablement, royalty, pick and pack, SJIT or commission discount). Copied as given; check them.`);
  }
  const days = done.flatMap(d => d.out.flatMap(o => o.settled.map(p => p.day).filter((v): v is number => v !== null)));
  const month = settleMonth(days);
  if (!month) throw new Error('No settlement dates in this file, so there is no month to make');
  const heads = (kind: Kind) => LAYOUT[kind].flatMap(h => (h === '@settlement' ? dateHeads(month.days) : [h]));
  const dayOf = new Map(dateHeads(month.days).map((h, i) => [h, month.days[i]] as [string, string]).filter(([, d]) => !!d));
  let outside = 0, outsideSum = 0;
  const files: MyntraFile[] = [];
  for (const d of done) {
    const hs = heads(d.kind);
    const rows = d.out.map(o => rowCells(o, hs, dayOf));
    d.out.forEach(o => o.settled.forEach(p => {
      if (p.day !== null && p.amount !== 0 && !month.days.includes(dayKey(p.day))) { outside++; outsideSum += p.amount; }
    }));
    const settled = d.out.reduce((s, o) => s + o.settled[0].amount + o.settled[1].amount, 0);
    const sheet = `${TITLE[d.kind]}_${month.name}`;
    files.push({ kind: d.kind, name: `${sheet}.xlsx`, sheet, bytes: await writeBook(sheet, hs, rows), orders: d.out.length, settled });
  }
  if (outside) notes.push(`${plural(outside, 'payment', 'payments')} (${rupees(outsideSum)}) were settled outside ${month.name[0]}${month.name.slice(1).toLowerCase()}. As in your old files they have no date column, but they are in total_actual_settlement.`);
  return { month, files, notes };
}
