import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';

const TABBABLE = 'a[href], button, input, select, textarea, [contenteditable="true"], [tabindex]';

/** Open dialogs, topmost last: only that one reacts to keys. */
const openPanels: HTMLElement[] = [];

function tabbables(panel: HTMLElement) {
  return [...panel.querySelectorAll<HTMLElement>(TABBABLE)].filter(
    (el) => el.tabIndex >= 0 && !el.matches(':disabled') && (el.checkVisibility?.({ visibilityProperty: true }) ?? true), // older Safari has no checkVisibility
  );
}

/**
 * Focus for a modal dialog: moves into `panelRef` (it needs tabIndex -1) unless an autoFocus field has it,
 * keeps Tab inside, and goes back to the opener on close. Without `onClose`, Escape is left to the content.
 */
export function useDialog(open: boolean, panelRef: RefObject<HTMLElement | null>, onClose?: () => void) {
  const openerRef = useRef<Element | null>(null);
  const wasOpenRef = useRef(false);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  // Read while rendering: autoFocus moves the focus before any effect runs.
  if (open && !wasOpenRef.current) {
    openerRef.current = document.activeElement;
  }
  wasOpenRef.current = open;

  useEffect(() => {
    const panel = panelRef.current;
    if (!open || !panel) {
      return;
    }
    openPanels.push(panel);
    if (!panel.contains(document.activeElement)) {
      panel.focus();
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (openPanels[openPanels.length - 1] !== panel) {
        return;
      }
      if (event.key === 'Escape' && closeRef.current) {
        event.preventDefault();
        event.stopPropagation(); // nothing behind the dialog may react to this Escape
        closeRef.current();
        return;
      }
      if (event.key !== 'Tab') {
        return;
      }
      const active = document.activeElement;
      const inside = panel.contains(active);
      if (!inside && active?.closest('[aria-modal="true"]')) {
        return; // a dialog of Excalidraw's, which keeps its own focus
      }
      const items = tabbables(panel);
      const edge = event.shiftKey ? items[0] : items[items.length - 1];
      if (!inside || active === edge || (event.shiftKey && active === panel) || items.length === 0) {
        event.preventDefault();
        (event.shiftKey ? items[items.length - 1] : items[0])?.focus();
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      openPanels.splice(openPanels.indexOf(panel), 1);
      // Still in the page: StrictMode's extra effect run. Focus elsewhere: something else took it on purpose.
      if (panel.isConnected || (document.activeElement && document.activeElement !== document.body)) {
        return;
      }
      if (openerRef.current instanceof HTMLElement && openerRef.current.isConnected) {
        openerRef.current.focus();
      } else {
        document.getElementById('main')?.focus({ preventScroll: true });
      }
    };
  }, [open, panelRef]);
}
