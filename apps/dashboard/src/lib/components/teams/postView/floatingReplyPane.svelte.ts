const POST_UNREAD_BAR_HEIGHT = 40;
const POST_UNREAD_BOTTOM_INSET = 56;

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
        left: rect.left,
        top: rect.top + topInset,
        bottom: rect.bottom,
        width: rect.width,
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
      return { top: topInset + POST_UNREAD_BAR_HEIGHT, bottom: POST_UNREAD_BOTTOM_INSET };
    },
    get bounds() {
      return bounds;
    },
  };
};
