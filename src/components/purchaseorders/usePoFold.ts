// A finished part of the PO form folds into one line (owner, 27 Dec 2026: the
// phone design's "finished sections fold into one line with an Edit button").
// It folds once it is complete AND the person has moved on past it — it ends in
// the top 40% of the view, so most of what is on screen comes after it (a short
// form never scrolls it fully away) — but only when things are still: 0.4 s after the last scroll,
// tap or focus change, never while a finger or button is down, and never while
// something in it has the cursor (so a tap is never lost and a fling is never
// stopped). What is on screen stays where it is: the content just after the
// part is measured before and after, and the scroll moves by exactly what it
// moved (a browser that already pulled the scroll back at the bottom of the
// form is not moved twice; the form's scroll box has scroll anchoring off).
// An order opened to edit, copied or raised from costing starts folded when
// the part is already complete. Edit opens it again; a part that stops being
// complete (a refused save, a field cleared) opens by itself and does not fold
// again until it has scrolled away once more.
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';

type Before = { height: number; anchor: Element | null; top: number };

export function useFoldWhenPast(part: RefObject<HTMLElement | null>, root: RefObject<HTMLElement | null>, complete: boolean, startFolded: boolean) {
  const [folded, setFolded] = useState(startFolded && complete);
  // A part that stops being complete opens, and stays open until it scrolls away again.
  const [wasComplete, setWasComplete] = useState(complete);
  if (wasComplete !== complete) { setWasComplete(complete); if (!complete && folded) setFolded(false); }
  const before = useRef<Before | null>(null);

  useEffect(() => {
    const el = part.current, box = root.current;
    if (folded || !complete || !el || !box) return;
    let timer = 0, down = false;
    const check = () => {
      const r = el.getBoundingClientRect();
      const view = box.getBoundingClientRect();
      if (down || r.bottom > view.top + view.height * 0.4 || el.contains(document.activeElement)) return;
      const anchor = el.nextElementSibling;
      before.current = { height: r.height, anchor, top: anchor?.getBoundingClientRect().top ?? 0 };
      setFolded(true);
    };
    const later = () => { window.clearTimeout(timer); timer = window.setTimeout(check, 400); };
    const press = () => { down = true; window.clearTimeout(timer); };
    const release = () => { down = false; later(); };
    const io = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(later, { root: box });
    io?.observe(el);
    box.addEventListener('scroll', later, { passive: true });
    box.addEventListener('focusin', later);
    box.addEventListener('pointerdown', press);
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
    return () => {
      window.clearTimeout(timer); io?.disconnect();
      box.removeEventListener('scroll', later); box.removeEventListener('focusin', later); box.removeEventListener('pointerdown', press);
      window.removeEventListener('pointerup', release); window.removeEventListener('pointercancel', release);
    };
  }, [folded, complete, part, root]);

  // Keep what is on screen still: move the scroll by exactly how far the content after the part moved.
  useLayoutEffect(() => {
    const b = before.current, el = part.current, box = root.current;
    before.current = null;
    if (!folded || !b || !el || !box) return;
    const moved = b.anchor?.isConnected ? b.top - b.anchor.getBoundingClientRect().top : b.height - el.getBoundingClientRect().height;
    if (moved) box.scrollTop = Math.max(0, box.scrollTop - moved);
  }, [folded, part, root]);

  return { folded: folded && complete, open: () => setFolded(false) };
}
