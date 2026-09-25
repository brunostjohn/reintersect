const PINCH_ZOOM_SCALE_TOLERANCE = 0.01;

export const floatingReplyPane = (getElement: () => HTMLElement | null) => {
  let topInset = $state(0);
  let keyboardInset = $state(0);
  let bounds = $state<{ left: number; top: number; bottom: number; width: number }>();
  $effect(() => {
    const element = getElement();
    if (!element) return;
    const measure = () => {
      const rect = element.getBoundingClientRect();
      topInset = Number.parseFloat(getComputedStyle(element).paddingTop) || 0;
      const viewport = window.visualViewport;
      const viewportBottom = viewport ? viewport.offsetTop + viewport.height : window.innerHeight;
      const keyboardOpen =
        viewport &&
        Math.abs(viewport.scale - 1) <= PINCH_ZOOM_SCALE_TOLERANCE &&
        viewport.height < Math.max(window.innerHeight, document.documentElement.clientHeight);
      const visibleBottom = keyboardOpen ? viewportBottom : Math.min(rect.bottom, viewportBottom);
      keyboardInset = Math.max(0, rect.bottom - visibleBottom);
      bounds = {
        left: rect.left + element.clientLeft,
        top: rect.top + topInset,
        bottom: visibleBottom,
        width: element.clientWidth,
      };
    };
    measure();
    const resize = new ResizeObserver(measure);
    resize.observe(element);
    window.addEventListener("resize", measure);
    window.visualViewport?.addEventListener("resize", measure);
    window.visualViewport?.addEventListener("scroll", measure);
    return () => {
      resize.disconnect();
      window.removeEventListener("resize", measure);
      window.visualViewport?.removeEventListener("resize", measure);
      window.visualViewport?.removeEventListener("scroll", measure);
    };
  });
  return {
    get viewportInsets() {
      return { top: topInset, bottom: keyboardInset };
    },
    get bounds() {
      return bounds;
    },
  };
};
