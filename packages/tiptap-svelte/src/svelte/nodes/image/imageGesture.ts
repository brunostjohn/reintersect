interface ImageGestureOptions {
  canOpen: () => boolean;
  open: (event: MouseEvent) => void;
  focus: () => void;
}

const MAX_CLICK_DISTANCE = 4;

export const attachImageGesture = (
  element: HTMLImageElement,
  { canOpen, open, focus }: ImageGestureOptions,
) => {
  const gesture = { canOpen: false, x: 0, y: 0 };
  const start = (event: PointerEvent) => {
    gesture.canOpen = canOpen() && event.button === 0;
    gesture.x = event.clientX;
    gesture.y = event.clientY;
  };
  const cancel = () => {
    gesture.canOpen = false;
  };
  const click = (event: MouseEvent) => {
    const { canOpen: canOpenOnStart, x, y } = gesture;
    cancel();
    if (!canOpenOnStart || Math.hypot(event.clientX - x, event.clientY - y) > MAX_CLICK_DISTANCE)
      return;
    open(event);
  };

  element.addEventListener("focus", focus);
  element.addEventListener("pointerdown", start);
  element.addEventListener("pointercancel", cancel);
  element.addEventListener("dragstart", cancel);
  element.addEventListener("click", click);
  return () => {
    element.removeEventListener("focus", focus);
    element.removeEventListener("pointerdown", start);
    element.removeEventListener("pointercancel", cancel);
    element.removeEventListener("dragstart", cancel);
    element.removeEventListener("click", click);
  };
};
