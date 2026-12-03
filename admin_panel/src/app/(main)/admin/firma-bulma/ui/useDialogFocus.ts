'use client';
import { useEffect, useRef } from 'react';
const FOCUSABLE = "a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex='-1'])";
const dialogs: HTMLElement[] = [];
let previousOverflow = '';
export function useDialogFocus(onClose: () => void, closeDisabled = false, enabled = true) {
  const dialogRef = useRef<HTMLElement>(null);
  const closeRef = useRef(onClose);
  const disabledRef = useRef(closeDisabled);
  closeRef.current = onClose;
  disabledRef.current = closeDisabled;
  useEffect(() => {
    if (!enabled) return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!dialogs.length) { previousOverflow = document.body.style.overflow; document.body.style.overflow = 'hidden'; }
    dialogs.push(dialog);
    (dialog.querySelector<HTMLElement>(FOCUSABLE) ?? dialog).focus();
    const keydown = (event: KeyboardEvent) => {
      if (dialogs.at(-1) !== dialog) return;
      if (event.key === 'Escape' && event.target instanceof Element && event.target.closest('[role=combobox][aria-expanded=true]')) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (!disabledRef.current) closeRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const items = [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(el=>el.offsetParent!==null);
      if (!items.length) { event.preventDefault(); dialog.focus(); return; }
      if (event.shiftKey && document.activeElement===items[0]) { event.preventDefault();items.at(-1)?.focus(); }
      else if (!event.shiftKey && document.activeElement===items.at(-1)) { event.preventDefault();items[0].focus(); }
    };
    document.addEventListener('keydown',keydown,true);
    return () => {
      const wasTop = dialogs.at(-1) === dialog;
      const index=dialogs.indexOf(dialog); if(index>=0) dialogs.splice(index,1);
      document.removeEventListener('keydown',keydown,true);
      if (!dialogs.length) document.body.style.overflow = previousOverflow;
      if (wasTop && previous?.isConnected) previous.focus();
    };
  }, [enabled]);
  return dialogRef;
}
