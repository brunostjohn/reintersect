const DIALOG_SELECTOR = "[role='dialog']";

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
