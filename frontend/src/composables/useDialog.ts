import { nextTick, onScopeDispose, watch } from 'vue';
import type { Ref } from 'vue';

const FOCUSABLE =
  'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

let openDialogs = 0;

// Dialogs teleport to <body>, so making #app inert keeps focus, clicks and screen readers out of the app
// behind them without touching the dialog itself.
function setBackgroundInert(inert: boolean) {
  document.getElementById('app')?.toggleAttribute('inert', inert);
}

export function isDialogOpen(): boolean {
  return openDialogs > 0;
}

export function useDialog(
  isOpen: () => boolean,
  panel: Ref<HTMLElement | null>,
  close: () => void
) {
  let returnFocus: HTMLElement | null = null;
  let counted = false;

  function release() {
    if (!counted) {
      return;
    }
    counted = false;
    openDialogs--;
    if (openDialogs === 0) {
      setBackgroundInert(false);
    }
  }

  // An unmount while open (a hot reload in `wails3 dev`) would otherwise leave the app inert.
  onScopeDispose(release);

  watch(isOpen, async (open) => {
    if (open) {
      returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      if (!counted) {
        counted = true;
        openDialogs++;
        setBackgroundInert(true);
      }
      await nextTick();
      const first = panel.value?.querySelector<HTMLElement>(FOCUSABLE);
      (first ?? panel.value)?.focus();
      return;
    }
    release();
    const el = returnFocus;
    returnFocus = null;
    if (el?.isConnected) {
      el.focus();
    }
  });

  function onKeydown(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
      return;
    }
    const el = panel.value;
    if (e.key !== 'Tab' || !el) {
      return;
    }
    const items = Array.from(el.querySelectorAll<HTMLElement>(FOCUSABLE));
    if (items.length === 0) {
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
      return;
    }
    if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
      return;
    }
    // With macOS' default keyboard navigation WebKit's Tab skips buttons, checkboxes and radios, so it can
    // leave the dialog from a control that isn't `last`; bring focus back to the other end.
    const backwards = e.shiftKey;
    setTimeout(() => {
      if (el.isConnected && !el.contains(document.activeElement)) {
        (backwards ? last : first).focus();
      }
    });
  }

  return { onKeydown };
}
