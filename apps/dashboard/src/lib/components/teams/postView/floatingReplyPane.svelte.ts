const POST_UNREAD_BOTTOM_INSET = 72;

export const floatingReplyPane = (getElement: () => HTMLElement | null) => {
  let topInset = $state(0);
  let bounds = $state<{ left: number; top: number; bottom: number; width: number }>();
  $effect(() => {
    const element = getElement();
    if (!element) return;
    const measure = () => {
      const rect = element.getBoundingClientRect();
      topInset = Number.parseFloat(getComputedStyle(element).paddingTop) || 0;
      bounds = {
        left: rect.left + element.clientLeft,
        top: rect.top + topInset,
        bottom: rect.bottom,
        width: element.clientWidth,
      };
    };
    measure();
    const resize = new ResizeObserver(measure);
    resize.observe(element);
    window.addEventListener("resize", measure);
    return () => {
      resize.disconnect();
      window.removeEventListener("resize", measure);
    };
  });
  return {
    get viewportInsets() {
      return { top: topInset, bottom: POST_UNREAD_BOTTOM_INSET };
    },
    get bounds() {
      return bounds;
    },
  };
};
