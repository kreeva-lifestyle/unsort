// A light tap felt on a button press (owner, 27 Dec 2026: "For all buttons
// can be add haptic?" — DailyWork only). Android phones: a short buzz through
// the Vibration API. iPhone: Safari has no Vibration API, but from iOS 18 a
// tap on a checkbox drawn as the system switch (<input type="checkbox"
// switch>) plays the light tick — so a hidden one is tapped through its label,
// inside the same press. Older iPhones and computers feel nothing.
const IOS = typeof navigator !== 'undefined'
  && (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

let busy = false;
let last = 0;

/** One light tap. Safe to call on any press: two calls within 80 ms (a label and its checkbox) give one tap. */
export function tapFeel(): void {
  const now = Date.now();
  if (busy || now - last < 80) return;
  last = now;
  try {
    if (!IOS) { if (typeof navigator.vibrate === 'function') navigator.vibrate(15); return; }
    busy = true; // the hidden switch's own clicks come back through the page's listener
    const label = document.createElement('label');
    label.setAttribute('aria-hidden', 'true');
    label.style.display = 'none';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.setAttribute('switch', '');
    input.tabIndex = -1;
    label.appendChild(input);
    document.head.appendChild(label);
    label.click();
    label.remove();
  } catch {
    // A feel is a nicety: a browser that refuses it must never break the press it rides on. Nothing to report.
  } finally {
    busy = false;
  }
}
