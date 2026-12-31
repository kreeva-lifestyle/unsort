// Portal dropdown pinned under an input. Used by the suggestion boxes instead
// of <datalist>, which iOS Safari never renders.
//
// Why a portal with fixed positioning rather than position:absolute inside
// the field: the challan item grid, table cells and SwipeRow wrappers all
// clip overflow, so an in-flow list gets cut off at the row edge. A fixed
// box measured from the input's bounding rect escapes every wrapper.
//
// The list opens below the box (owner, 31 Dec 2026: on iPhone it opened above
// the sub-component box while typing). When the keyboard leaves too little
// room below, the form scrolls up first — never so far that the box goes off
// the screen or under the sheet's sticky title — and only then, if still
// neither the list nor three rows of it fit below, the list goes above. A field near the end of a form
// cannot scroll up on its own, so while the keyboard is up the form gets that
// much room after its end (.list-room in index.css, as native apps grow their
// scroll room by the keyboard); the room goes when the keyboard does. The form
// is moved only when the list opens, its rows change or the keyboard comes up,
// never while the person scrolls it.
import { Children, isValidElement, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { T } from '../../lib/theme';

interface Pos { top?: number; bottom?: number; left: number; width: number; maxHeight: number }

const GAP = 4;
const MIN_WIDTH = 220;
const LIST_MAX = 220;
const ROW = 41;                // one option: 40 px and its line
const ENOUGH_BELOW = 140;      // below when the whole list, or this much of it, fits there

/** Rows the list shows: each option, plus a group's heading (CatalogPicker groups its options). */
function countRows(children: ReactNode): number {
  let n = 0;
  Children.forEach(children, c => {
    if (!isValidElement(c)) return;
    const p = c.props as { role?: string; children?: ReactNode };
    n += p.role === 'option' ? 1 : Math.max(1, countRows(p.children));
  });
  return n;
}

/** The nearest box that scrolls the input (a sheet, a form's body, the page's main area), else the page. */
function scroller(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const oy = getComputedStyle(p).overflowY;
    if ((oy === 'auto' || oy === 'scroll') && p.scrollHeight > p.clientHeight + 1) return p;
  }
  return document.scrollingElement as HTMLElement | null;
}

/** The phone keyboard is up: the shown area is well short of the window. */
const keyboardUp = () => { const vv = window.visualViewport; return !!vv && vv.height + vv.offsetTop < window.innerHeight - 100; };
const roomy = new Set<HTMLElement>();
function dropRoom(box: HTMLElement) {
  box.classList.remove('list-room'); box.style.removeProperty('--list-room');
  roomy.delete(box);
  if (!roomy.size) window.visualViewport?.removeEventListener('resize', release);
}
function release() { if (!keyboardUp()) roomy.forEach(dropRoom); }
/** More room after the end of a form, until the keyboard goes down. */
function addRoom(box: HTMLElement, px: number) {
  if (!roomy.size) window.visualViewport?.addEventListener('resize', release);
  roomy.add(box);
  const now = parseFloat(box.style.getPropertyValue('--list-room')) || 0;
  box.style.setProperty('--list-room', `${Math.ceil(Math.min(window.innerHeight, now + px))}px`);
  box.classList.add('list-room');
}

/** Where that box starts to show: the screen's top, the box's own edge, or under a bar pinned at its top (a sheet's sticky title). */
function shownTop(box: HTMLElement, viewTop: number): number {
  if (box === document.scrollingElement) return viewTop;
  let top = Math.max(viewTop, box.getBoundingClientRect().top);
  for (const c of Array.from(box.children)) {
    if (getComputedStyle(c).position !== 'sticky') continue;
    const cr = c.getBoundingClientRect();
    if (cr.top <= top + 1 && cr.bottom > top) top = cr.bottom;
  }
  return top;
}

export default function AnchoredList({ anchor, open, children }: { anchor: HTMLElement | null; open: boolean; children: ReactNode }) {
  const [pos, setPos] = useState<Pos | null>(null);
  const rows = countRows(children);
  const nudges = useRef(0);

  useLayoutEffect(() => {
    if (!open || !anchor) { setPos(null); return; }
    nudges.current = 0;
    const measure = (mayScroll: boolean) => {
      // visualViewport shrinks when the iOS keyboard is up; window.innerHeight
      // does not, so it is the only honest measure of the room left.
      const vv = window.visualViewport;
      const viewTop = vv ? vv.offsetTop : 0;
      const viewBottom = vv ? vv.height + vv.offsetTop : window.innerHeight;
      const want = Math.min(LIST_MAX, rows * ROW + 2);
      let r = anchor.getBoundingClientRect();
      const box = mayScroll && viewBottom - r.bottom - GAP < want && nudges.current < 3 ? scroller(anchor) : null;
      if (box) {
        const lift = Math.min(want - (viewBottom - r.bottom - GAP), r.top - shownTop(box, viewTop) - 8);   // the field stays in view
        if (lift > 1) {
          const before = box.scrollTop;
          const short = lift - (box.scrollHeight - box.clientHeight - before);   // what the form cannot scroll by itself
          const roomed = short > 1 && box !== document.scrollingElement && keyboardUp();
          if (roomed) addRoom(box, short);
          box.scrollTop = before + lift;
          const moved = anchor.getBoundingClientRect();
          if (moved.top < r.top - 1) { nudges.current++; r = moved; }
          else { box.scrollTop = before; if (roomed) dropRoom(box); }   // that box does not carry the field (a fixed sheet, a sticky bar): leave it as it was
        }
      }
      const below = viewBottom - r.bottom - GAP;
      const above = r.top - viewTop - GAP;
      const width = Math.max(MIN_WIDTH, r.width);
      const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8));
      if (below >= Math.min(want, ENOUGH_BELOW) || below >= above) {
        setPos({ top: r.bottom + GAP, left, width, maxHeight: Math.max(ROW, Math.min(LIST_MAX, below)) });
      } else {
        setPos({ bottom: window.innerHeight - r.top + GAP, left, width, maxHeight: Math.max(ROW, Math.min(LIST_MAX, above)) });
      }
    };
    const onScroll = () => measure(false);   // follow a scroll, never fight it
    const onResize = () => measure(true);    // the keyboard came up or the window changed
    measure(true);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onResize);
    window.visualViewport?.addEventListener('resize', onResize);
    window.visualViewport?.addEventListener('scroll', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onResize);
      window.visualViewport?.removeEventListener('resize', onResize);
      window.visualViewport?.removeEventListener('scroll', onScroll);
    };
  }, [open, anchor, rows]);

  if (!open || !pos) return null;
  return createPortal(
    <div
      role="listbox"
      style={{
        position: 'fixed', top: pos.top, bottom: pos.bottom, left: pos.left, width: pos.width, maxHeight: pos.maxHeight,
        overflowY: 'auto', WebkitOverflowScrolling: 'touch', zIndex: 1000,
        background: T.s3, border: `1px solid ${T.bd2}`, borderRadius: 8, boxShadow: '0 8px 24px rgba(0,0,0,.45)',
      }}
    >
      {children}
    </div>,
    document.body,
  );
}
