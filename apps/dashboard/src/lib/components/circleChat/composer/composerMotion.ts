import type { TransitionConfig } from "svelte/transition";
import { cubicOut } from "svelte/easing";
import { prefersReducedMotion } from "svelte/motion";
import { QUEUE_REDUCED_MOTION_MS } from "$lib/components/agents/queue/queueMotion.svelte";
import { makeEaseSampler } from "$lib/motion/smokyDissolve";

const STAGED_REVEAL_MS = 240;

const OPEN_SHARE = 0.45;
const FADE_SHARE = 0.5;

const EASE_OUT = makeEaseSampler("cubic-bezier(0.23, 1, 0.32, 1)");

interface TransitionOptions {
  readonly direction: "in" | "out" | "both";
}

const fadeOnly = (): TransitionConfig => ({
  duration: QUEUE_REDUCED_MOTION_MS,
  easing: cubicOut,
  css: (t) => `opacity: ${t};`,
});

const stage = (elapsed: number, from: number, to: number) =>
  EASE_OUT(Math.min(Math.max((elapsed - from) / (to - from), 0), 1));

export const openThenFade = (
  node: HTMLElement,
  _params?: undefined,
  { direction }: TransitionOptions = { direction: "both" },
): TransitionConfig => {
  if (prefersReducedMotion.current) return fadeOnly();

  const height = node.offsetHeight;
  const closing = direction === "out";

  return {
    duration: STAGED_REVEAL_MS,
    css: (t) => {
      const elapsed = closing ? 1 - t : t;
      const open = closing ? 1 - stage(elapsed, FADE_SHARE, 1) : stage(elapsed, 0, OPEN_SHARE);
      const shown = closing ? 1 - stage(elapsed, 0, FADE_SHARE) : stage(elapsed, OPEN_SHARE, 1);

      return `height: ${open * height}px; opacity: ${shown}; overflow: hidden;`;
    },
  };
};
