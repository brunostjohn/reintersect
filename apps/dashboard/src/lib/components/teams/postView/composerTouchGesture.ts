interface ComposerTouch {
  x: number;
  y: number;
  startedAt: number;
  editor: HTMLElement | null;
  scrollTop: number;
  scrollBottom: number;
  claimed: boolean;
}

export const dismissComposerOnSwipe = (element: HTMLElement) => {
  const gesture: { current?: ComposerTouch } = {};
  const reset = () => {
    gesture.current = undefined;
  };
  const start = (event: TouchEvent) => {
    if (event.touches.length !== 1) {
      reset();
      return;
    }

    const [touch] = event.touches;
    const active = element.ownerDocument.activeElement;
    const scroller =
      event.target instanceof Element
        ? event.target.closest<HTMLElement>("[data-scroll-area-viewport], textarea")
        : null;
    gesture.current = {
      x: touch.clientX,
      y: touch.clientY,
      startedAt: event.timeStamp,
      editor:
        active instanceof HTMLElement &&
        element.contains(active) &&
        active.matches('[contenteditable="true"], textarea')
          ? active
          : null,
      scrollTop: scroller?.scrollTop ?? 0,
      scrollBottom: scroller
        ? scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop
        : 0,
      claimed: false,
    };
  };
  const isSelectionGesture = (origin: ComposerTouch, event: TouchEvent) => {
    const selection = element.ownerDocument.getSelection();
    const selectingText =
      selection?.isCollapsed === false && origin.editor?.contains(selection.anchorNode);
    const holdingCaret = !origin.claimed && event.timeStamp - origin.startedAt > 450;
    return selectingText || holdingCaret;
  };
  const move = (event: TouchEvent) => {
    const origin = gesture.current;
    if (event.touches.length !== 1) {
      reset();
      return;
    }
    if (!origin) return;

    const [touch] = event.touches;
    const down = touch.clientY - origin.y;
    const across = Math.abs(touch.clientX - origin.x);
    if (Math.abs(down) <= across) return;

    if (isSelectionGesture(origin, event)) return;

    const remainingScroll = down > 0 ? origin.scrollTop : origin.scrollBottom;
    if (remainingScroll > 0) return;

    origin.claimed = true;
    event.preventDefault();
    if (down >= 24 && element.ownerDocument.activeElement === origin.editor) origin.editor?.blur();
  };

  element.addEventListener("touchstart", start, { passive: true });
  element.addEventListener("touchmove", move, { passive: false });
  element.addEventListener("touchend", reset);
  element.addEventListener("touchcancel", reset);

  return () => {
    element.removeEventListener("touchstart", start);
    element.removeEventListener("touchmove", move);
    element.removeEventListener("touchend", reset);
    element.removeEventListener("touchcancel", reset);
  };
};
