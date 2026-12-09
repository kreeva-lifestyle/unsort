// Delete on the keyboard removes what is selected on the Flow canvas (owner,
// 9 Dec 2026: "if we select a step and click delete button on keyboard then
// it should get removed"). It does exactly what the Remove button does, so a
// step still asks first. Backspace counts too: it is the delete key on a
// laptop that has no other. Nothing happens while a field is being typed in,
// while a pop-up is open, with Ctrl / Alt / ⌘ held, or on a held-down key.
import { useEffect, useRef } from 'react';

export function useDeleteKey(on: boolean, onDelete: () => void) {
  const fn = useRef(onDelete);
  fn.current = onDelete;
  useEffect(() => {
    if (!on) return;
    const h = (e: KeyboardEvent) => {
      if ((e.key !== 'Delete' && e.key !== 'Backspace') || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target instanceof Element ? e.target : null;
      if (t?.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (document.body.classList.contains('modal-open') || document.querySelector('.modal-inner')) return;
      e.preventDefault();
      fn.current();
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [on]);
}
