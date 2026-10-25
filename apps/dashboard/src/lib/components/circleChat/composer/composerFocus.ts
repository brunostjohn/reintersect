import { tick } from "svelte";

const DIALOG_SELECTOR = "[role='dialog']";

export const focusStayedWithin = (scope: Element | null) => {
  const active = document.activeElement;

  return active === null || active === document.body || (scope?.contains(active) ?? false);
};

export const returnFocusIfWithin = (scope: Element | null, focus: () => void) => {
  if (focusStayedWithin(scope)) void tick().then(focus);
};

export const focusAfterClosingDialog = (focus: () => void) => {
  const active = document.activeElement;
  const dialog = active instanceof Element ? active.closest(DIALOG_SELECTOR) : null;

  if (dialog === null) {
    focus();
    return;
  }

  const observer = new MutationObserver(() => {
    if (dialog.isConnected) return;

    observer.disconnect();
    requestAnimationFrame(focus);
  });

  observer.observe(document.body, { childList: true, subtree: true });
};
