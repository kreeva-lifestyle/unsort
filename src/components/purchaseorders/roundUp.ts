// Buy whole numbers (owner, 27 Dec 2026: "Any decimal while raising a PO
// through product costing should auto show in buffer — 255.7 is bought as
// 256. A total round off. Same while calculating in the PO module."). A
// quantity the app works out is rounded UP to a whole number, and what that
// adds over the plan is the line's buffer. Pure.
const r2 = (x: number) => Math.round(x * 100) / 100;
/** 255.7 → { qty: 256, extra: 0.3 }; a whole number stays as it is. */
export function roundUp(exact: number): { qty: number; extra: number } {
  const e = r2(exact);
  const qty = Math.ceil(e - 1e-9);
  return { qty, extra: r2(qty - e) };
}
