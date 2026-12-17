// The embroidery-only part of the job form above "Material given": what Inventory and Spare Parts
// hold of the design (SkuStockPanel, owner 17 Dec 2026), then the sub-components. One component, so
// the form — at its size limit — names the pair once.
import SkuStockPanel from './SkuStockPanel';
import SubComponentRows from './SubComponentRows';

export default function JobEmbroidery(p: Parameters<typeof SubComponentRows>[0]) {
  return <><SkuStockPanel sku={p.sku} /><SubComponentRows {...p} /></>;
}
