interface PanTouch {
  x: number;
  y: number;
}

const scrollsVertically = (node: HTMLElement) => {
  const { overflowY } = getComputedStyle(node);
  return (overflowY === "auto" || overflowY === "scroll") && node.scrollHeight > node.clientHeight;
};

const canScroll = (node: HTMLElement, fingerDown: boolean) =>
  fingerDown ? node.scrollTop > 0 : node.scrollTop + node.clientHeight < node.scrollHeight;

const scrollerConsumes = (
  target: Element | null,
  boundary: HTMLElement,
  fingerDown: boolean,
): boolean => {
  if (!(target instanceof HTMLElement)) return false;
  if (scrollsVertically(target) && canScroll(target, fingerDown)) return true;
  if (target === boundary) return false;

  return scrollerConsumes(target.parentElement, boundary, fingerDown);
};

export const containViewportPan = (element: HTMLElement) => {
  const gesture: { current?: PanTouch } = {};
  const reset = () => {
    gesture.current = undefined;
  };
  const start = (event: TouchEvent) => {
    if (event.touches.length !== 1) {
      reset();
      return;
    }

    const [touch] = event.touches;
    gesture.current = { x: touch.clientX, y: touch.clientY };
  };
  const move = (event: TouchEvent) => {
    const origin = gesture.current;
    if (!origin || event.touches.length !== 1 || !event.cancelable) return;

    const [touch] = event.touches;
    const down = touch.clientY - origin.y;
    const across = Math.abs(touch.clientX - origin.x);
    if (Math.abs(down) <= across) return;

    const target = event.target instanceof Element ? event.target : null;
    if (scrollerConsumes(target, element, down > 0)) return;

    event.preventDefault();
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
