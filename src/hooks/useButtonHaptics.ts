// Every press of a button, link, switch, tab or tick box in DailyWork gives a
// light tap (lib/haptics; owner, 27 Dec 2026 — DailyWork only, Playbook keeps
// its own feel). One listener for the whole page, on the capture side so a
// button that stops its click still taps; a disabled control fires no click,
// and one marked aria-disabled is skipped. DailyWork stays mounted behind
// Playbook, so a press while Playbook shows is left alone — except on a Flow
// floor phone (`always`), which only ever shows DailyWork's floor screens.
import { useEffect } from 'react';
import { tapFeel } from '../lib/haptics';
import { getDivision } from '../lib/division';

const PRESSABLE = 'button, [role="button"], [role="switch"], [role="radio"], [role="tab"], [role="menuitem"], [role="option"], a[href], summary, label[for], input[type="checkbox"], input[type="radio"], input[type="submit"], input[type="button"]';

export function useButtonHaptics({ always = false }: { always?: boolean } = {}): void {
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (!always && getDivision() === 'playbook') return;
      const el = e.target instanceof Element ? e.target.closest(PRESSABLE) : null;
      if (!el || el.closest('[aria-disabled="true"]')) return;
      tapFeel();
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [always]);
}
