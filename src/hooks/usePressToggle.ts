// A button that opens and closes something, made to answer the first press (owner, 31 Dec 2026: on the
// office PC a click on the PO form's In stock arrow "does nothing"). It toggles when the mouse button goes
// down, so the press still counts if the page moves before the button is let go (a click needs the press
// and the release on the same element), and the second press of a double-click is ignored, so a
// double-click opens once instead of opening and closing again. A tap on a phone sends the same press
// after the finger lifts (never while scrolling). The click that follows a press is skipped — the press
// already toggled — while a click with no press before it (Enter, Space, a screen reader) toggles.
import { useRef } from 'react';

export function usePressToggle(onToggle: () => void) {
  const pressedAt = useRef(0);   // a press whose click has not come yet
  return {
    onMouseDown: (e: React.MouseEvent) => {
      if (e.button !== 0) return;
      pressedAt.current = Date.now();
      if (e.detail <= 1) onToggle();   // the 2nd press of a double-click only swallows its own click
    },
    onClick: () => {
      const fromPress = pressedAt.current > 0 && Date.now() - pressedAt.current < 1000;
      pressedAt.current = 0;
      if (!fromPress) onToggle();
    },
  };
}
