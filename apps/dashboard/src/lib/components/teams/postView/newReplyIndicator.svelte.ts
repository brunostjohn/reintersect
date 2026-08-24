import type { TransitionConfig } from "svelte/transition";
import { cubicIn } from "svelte/easing";
import { prefersReducedMotion } from "svelte/motion";

const NEW_REPLY_INDICATOR_EXIT_DURATION_MS = 1500;

export const newReplyIndicatorExit = (_node: Element): TransitionConfig => ({
  duration: prefersReducedMotion.current ? 0 : NEW_REPLY_INDICATOR_EXIT_DURATION_MS,
  easing: cubicIn,
  css: (t) => `opacity: ${t};`,
});
