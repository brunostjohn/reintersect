import type { FlipParams } from "svelte/animate";
import type { TransitionConfig } from "svelte/transition";
import { cubicInOut, cubicOut } from "svelte/easing";
import { prefersReducedMotion } from "svelte/motion";

export const QUEUE_MOTION_MS = 180;
export const QUEUE_REDUCED_MOTION_MS = 120;

export const layoutMove = (): FlipParams => ({
  duration: prefersReducedMotion.current ? 0 : QUEUE_MOTION_MS,
  easing: cubicInOut,
});

export const reveal = (node: HTMLElement): TransitionConfig => {
  if (prefersReducedMotion.current) {
    return { duration: QUEUE_REDUCED_MOTION_MS, easing: cubicOut, css: (t) => `opacity: ${t};` };
  }

  const height = node.offsetHeight;

  return {
    duration: QUEUE_MOTION_MS,
    easing: cubicOut,
    css: (t, u) =>
      `height: ${t * height}px; opacity: ${t}; overflow: hidden; transform: translate3d(0, ${u * 4}px, 0);`,
  };
};
