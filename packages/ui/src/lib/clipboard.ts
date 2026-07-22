const copyUsingSelection = (text: string) => {
  if (typeof document === "undefined" || typeof document.execCommand !== "function") {
    throw new Error("Selection-based clipboard copying is unavailable");
  }

  const previouslyFocused =
    document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const focusedParent = previouslyFocused?.parentElement;
  const openDialogs = document.querySelectorAll<HTMLElement>(
    '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]',
  );
  const selectionHost =
    previouslyFocused?.closest<HTMLElement>('[role="dialog"], [role="alertdialog"]') ??
    openDialogs[openDialogs.length - 1] ??
    (focusedParent === document.documentElement ? null : focusedParent) ??
    document.body;
  const copyInput = document.createElement("textarea");

  copyInput.value = text;
  copyInput.readOnly = true;
  copyInput.style.position = "fixed";
  copyInput.style.top = "0";
  copyInput.style.left = "-9999px";
  copyInput.style.fontSize = "16px";

  selectionHost.append(copyInput);

  try {
    copyInput.focus({ preventScroll: true });
    copyInput.select();
    copyInput.setSelectionRange(0, copyInput.value.length);

    if (!document.execCommand("copy")) {
      throw new Error("Selection-based clipboard copying was rejected");
    }
  } finally {
    copyInput.remove();

    try {
      if (previouslyFocused?.isConnected) previouslyFocused.focus({ preventScroll: true });
    } catch {
      // Focus restoration must not turn a successful copy into a reported failure.
    }
  }
};

export const copyTextToClipboard = async (text: string) => {
  const clipboard = typeof navigator === "undefined" ? undefined : navigator.clipboard;

  if (globalThis.isSecureContext && typeof clipboard?.writeText === "function") {
    try {
      await clipboard.writeText(text);
      return;
    } catch {
      // Try the selection-based fallback below.
    }
  }

  copyUsingSelection(text);
};
