// What presses feel like in DailyWork (lib/haptics; owner, 27 Dec 2026 —
// DailyWork only, Playbook keeps its own feel). A light tap on every press of
// a button, link, switch, tab or tick box: one listener for the whole page, on
// the capture side so a button that stops its click still taps; a disabled
// control fires no click, and one marked aria-disabled is skipped. The error
// feel when a red error box (role="alert") appears within 4 s of a press — a
// save refused — and, from the toast hook, on every error toast. DailyWork
// stays mounted behind Playbook, so nothing is felt while Playbook shows —
// except on a Flow floor phone (`always`), which only shows the floor screens.
import { useEffect } from 'react';
import { tapFeel, errorFeel } from '../lib/haptics';
import { getDivision } from '../lib/division';

const PRESSABLE = 'button, [role="button"], [role="switch"], [role="radio"], [role="tab"], [role="menuitem"], [role="option"], a[href], summary, label[for], input[type="checkbox"], input[type="radio"], input[type="submit"], input[type="button"]';
const ALERT = '[role="alert"]';

export function useHaptics({ always = false }: { always?: boolean } = {}): void {
  useEffect(() => {
    const live = () => always || getDivision() !== 'playbook';
    let pressedAt = 0;
    const onClick = (e: MouseEvent) => {
      if (!live()) return;
      const el = e.target instanceof Element ? e.target.closest(PRESSABLE) : null;
      if (!el || el.closest('[aria-disabled="true"]')) return;
      pressedAt = Date.now();
      tapFeel();
    };
    // Only right after a press: a box that was already there, or one that shows while typing, is not a new failure.
    const watch = new MutationObserver(list => {
      if (Date.now() - pressedAt > 4000 || !live()) return;
      const appeared = list.some(m => Array.from(m.addedNodes).some(n => n instanceof Element && (n.matches(ALERT) || !!n.querySelector(ALERT))));
      if (appeared) errorFeel();
    });
    document.addEventListener('click', onClick, true);
    watch.observe(document.body, { childList: true, subtree: true });
    return () => { document.removeEventListener('click', onClick, true); watch.disconnect(); };
  }, [always]);
}
