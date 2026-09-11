interface SculptureScrollOptions {
  target: HTMLElement;
  onDelta: (delta: number) => void;
}

export const observeSculptureScroll = ({ target, onDelta }: SculptureScrollOptions) => {
  const position = { scrollY: window.scrollY, touchY: null as number | null };

  const atScrollBoundary = (delta: number) => {
    const maximum = document.documentElement.scrollHeight - window.innerHeight;

    return delta > 0 ? window.scrollY >= maximum - 1 : window.scrollY <= 1;
  };

  const handleScroll = () => {
    const next = window.scrollY;
    const delta = next - position.scrollY;
    position.scrollY = next;
    if (delta) onDelta(delta);
  };

  const handleWheel = (event: WheelEvent) => {
    const multiplier = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : 1;
    const delta =
      event.deltaMode === WheelEvent.DOM_DELTA_PAGE
        ? event.deltaY * window.innerHeight
        : event.deltaY * multiplier;

    if (delta && atScrollBoundary(delta)) onDelta(delta);
  };

  const handleTouchStart = (event: TouchEvent) => {
    position.touchY = event.touches.item(0)?.clientY ?? null;
  };

  const handleTouchMove = (event: TouchEvent) => {
    const next = event.touches.item(0)?.clientY ?? null;
    const previous = position.touchY;
    position.touchY = next;
    if (next === null || previous === null) return;

    const delta = previous - next;
    if (delta && atScrollBoundary(delta)) onDelta(delta);
  };

  const handleTouchEnd = () => {
    position.touchY = null;
  };

  window.addEventListener("scroll", handleScroll, { passive: true });
  target.addEventListener("wheel", handleWheel, { passive: true });
  target.addEventListener("touchstart", handleTouchStart, { passive: true });
  target.addEventListener("touchmove", handleTouchMove, { passive: true });
  target.addEventListener("touchend", handleTouchEnd, { passive: true });
  target.addEventListener("touchcancel", handleTouchEnd, { passive: true });

  return () => {
    window.removeEventListener("scroll", handleScroll);
    target.removeEventListener("wheel", handleWheel);
    target.removeEventListener("touchstart", handleTouchStart);
    target.removeEventListener("touchmove", handleTouchMove);
    target.removeEventListener("touchend", handleTouchEnd);
    target.removeEventListener("touchcancel", handleTouchEnd);
  };
};
