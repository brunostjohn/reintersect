interface TargetInputOptions {
  element: HTMLElement | null;
  onInteraction: () => void;
}

export const observeTargetInput = ({ element, onInteraction }: TargetInputOptions) => {
  if (element === null) return;

  const document = element.ownerDocument;
  const pointer = { selecting: false };
  const release = () => {
    pointer.selecting = false;
  };
  const cancel = (event: Event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest('[contenteditable="true"], textarea')) return;

    if (event.type === "touchstart" && target?.closest('button, a, input, select, [role="button"]'))
      return;

    if (event.type === "pointerdown") {
      pointer.selecting =
        event instanceof MouseEvent &&
        event.button === 0 &&
        !event.defaultPrevented &&
        !target?.closest('button, a, input, select, [role="button"]');
      if (event.target !== element) return;
    }
    if (
      event instanceof KeyboardEvent &&
      (!["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].includes(event.key) ||
        event.defaultPrevented ||
        target?.closest("input") ||
        (event.key === " " && target?.closest("button")))
    )
      return;
    onInteraction();
  };
  const select = () => {
    if (!pointer.selecting) return;

    const selection = document.getSelection();
    if (selection?.isCollapsed !== false || !element.contains(selection.anchorNode)) return;

    release();
    onInteraction();
  };
  const gestures = ["wheel", "touchstart", "touchmove", "pointerdown", "keydown"] as const;
  for (const gesture of gestures) element.addEventListener(gesture, cancel, { passive: true });
  document.addEventListener("selectionchange", select);
  document.addEventListener("pointerup", release);
  document.addEventListener("pointercancel", release);
  return () => {
    for (const gesture of gestures) element.removeEventListener(gesture, cancel);
    document.removeEventListener("selectionchange", select);
    document.removeEventListener("pointerup", release);
    document.removeEventListener("pointercancel", release);
  };
};
