import type { TransitionConfig } from "svelte/transition";
import { prefersReducedMotion } from "svelte/motion";
import { QUEUE_REDUCED_MOTION_MS } from "$lib/components/agents/queue/queueMotion.svelte";
import { makeEaseSampler } from "$lib/motion/smokyDissolve";

const MATERIALISE_MS = 420;
const DISSOLVE_MS = 140;
const MATERIALISE_FROM_SCALE = 0.94;
const MATERIALISE_BLUR_PX = 4;
const MATERIALISE_STEP_MS = 120;
const MATERIALISE_SPREAD_MS = 720;

const EASE_OUT = makeEaseSampler("cubic-bezier(0.23, 1, 0.32, 1)");

const arrivals = { batch: { size: 0 } };

const joinArrivals = () => {
  const { batch } = arrivals;
  const index = batch.size;
  batch.size += 1;

  if (index === 0) queueMicrotask(() => (arrivals.batch = { size: 0 }));

  return { batch, index };
};

const staggerDelay = ({ batch, index }: ReturnType<typeof joinArrivals>) =>
  index * Math.min(MATERIALISE_STEP_MS, MATERIALISE_SPREAD_MS / Math.max(1, batch.size - 1));

const fadeOnly = (): TransitionConfig => ({
  duration: QUEUE_REDUCED_MOTION_MS,
  easing: EASE_OUT,
  css: (t) => `opacity: ${t};`,
});

const appearance = (duration: number, delay = 0): TransitionConfig => ({
  delay,
  duration,
  easing: EASE_OUT,
  css: (t, u) =>
    `opacity: ${t}; filter: blur(${u * MATERIALISE_BLUR_PX}px); transform: scale(${MATERIALISE_FROM_SCALE + (1 - MATERIALISE_FROM_SCALE) * t});`,
});

export const materialise = (_node: Element) => {
  if (prefersReducedMotion.current) return fadeOnly();

  const arrival = joinArrivals();

  return () => appearance(MATERIALISE_MS, staggerDelay(arrival));
};

export const dissolve = (_node: Element): TransitionConfig =>
  prefersReducedMotion.current ? fadeOnly() : appearance(DISSOLVE_MS);
