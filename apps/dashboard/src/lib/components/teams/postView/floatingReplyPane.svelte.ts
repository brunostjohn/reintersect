import { ViewportFrame } from "@reintersect/ui";
import { untrack } from "svelte";

export const floatingReplyPane = (getElement: () => HTMLElement | null) => {
  const frame = new ViewportFrame();
  let topInset = $state(0);
  let bounds = $state<{ left: number; top: number; bottom: number; width: number }>();
  const measure = (element: HTMLElement) => {
    const rect = element.getBoundingClientRect();
    const frameBottom = document.body.getBoundingClientRect().bottom;
    const { offsetTop, keyboardHeight } = untrack(() => frame.measurement);
    topInset = Number.parseFloat(getComputedStyle(element).paddingTop) || 0;
    bounds = {
      left: rect.left + element.clientLeft,
      top: rect.top - offsetTop + topInset,
      bottom: (keyboardHeight > 0 ? frameBottom : Math.min(rect.bottom, frameBottom)) - offsetTop,
      width: element.clientWidth,
    };
  };
  $effect(() => {
    const element = getElement();
    if (!element) return;
    const remeasure = () => measure(element);
    untrack(remeasure);
    const resize = new ResizeObserver(remeasure);
    resize.observe(element);
    window.addEventListener("resize", remeasure);
    return () => {
      resize.disconnect();
      window.removeEventListener("resize", remeasure);
    };
  });
  $effect(() => {
    const element = getElement();
    frame.measurement;
    if (!element) return;
    untrack(() => measure(element));
  });
  return {
    get viewportInsets() {
      return { top: topInset };
    },
    get bounds() {
      return bounds;
    },
  };
};
