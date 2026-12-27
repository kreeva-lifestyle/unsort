// Settings → Pricing: the app-wide inputs behind the Price Projector mini —
// per-category thresholds, profit defaults and the costing default. Each card
// saves its own app_settings key. The stitching cost heads were removed (owner,
// 27 Dec 2026): every costing sheet already carries its own labour lines.
import { useEffect, useState } from 'react';
import { T } from '../../lib/theme';
import { friendlyError } from '../../lib/friendlyError';
import { SkeletonRows } from '../ui/Skeleton';
import { loadPricingConfig, PricingConfig } from '../minis/pricing/pricingConfig';
import PricingThresholds from './pricing/PricingThresholds';
import PricingDefaults from './pricing/PricingDefaults';
import CostingDefaults from './pricing/CostingDefaults';

export default function PricingSettings({ addToast }: { addToast: (msg: string, type?: string) => void }) {
  const [config, setConfig] = useState<PricingConfig | null>(null);

  useEffect(() => {
    loadPricingConfig().then(({ config: c, error }) => {
      if (error) addToast('Could not load pricing settings — ' + friendlyError(error), 'error');
      setConfig(c);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!config) return <SkeletonRows rows={4} />;
  return (
    <div style={{ maxWidth: 720 }}>
      <div style={{ fontSize: 14, fontWeight: 700, fontFamily: T.sora, color: T.tx, marginBottom: 4 }}>Pricing</div>
      <div style={{ fontSize: 11, color: T.tx3, marginBottom: 16, lineHeight: 1.5 }}>
        Used by the Price Projector and Product Costing (Minis). The cost of a product comes from its costing sheet, labour lines included; thresholds flag products that earn too little or cost too much; the costing default pre-fills new sheets.
      </div>
      <PricingThresholds thresholds={config.thresholds} addToast={addToast} onSaved={t => setConfig({ ...config, thresholds: t })} />
      <PricingDefaults defaults={config.defaults} addToast={addToast} onSaved={d => setConfig({ ...config, defaults: d })} />
      <CostingDefaults defaults={config.costing} addToast={addToast} onSaved={c => setConfig({ ...config, costing: c })} />
    </div>
  );
}
