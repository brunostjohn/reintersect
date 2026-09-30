import type { TransitionConfig } from "svelte/transition";
import { cubicOut } from "svelte/easing";
import { fade } from "svelte/transition";

export const LIVE_DOCK =
  "pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-end gap-2 px-2 pb-2 max-md:px-0";

export const LIVE_CARD =
  "pointer-events-auto flex max-h-[60%] min-h-0 w-full max-w-xl flex-col overflow-hidden rounded-xl border border-card-foreground/15 bg-primary-foreground/85 text-primary shadow-lg outline-none backdrop-blur-lg backdrop-saturate-150 dark:backdrop-brightness-75";

const EMERGE_MS = 200;

const SINK_MS = 150;

const DOCK_GAP_PX = 8;

const SHADOW_ROOM_PX = 24;

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

const reducedMotion = () => globalThis.matchMedia?.(REDUCED_MOTION).matches === true;

const throughTheSlot = (node: HTMLElement, duration: number): TransitionConfig => {
  if (reducedMotion()) return fade(node, { duration: SINK_MS });

  const travel = node.offsetHeight + DOCK_GAP_PX;

  return {
    duration,
    easing: cubicOut,
    css: (t, u) =>
      `margin-bottom: ${-u * travel}px; opacity: ${Math.min(t * 2, 1)}; clip-path: inset(-${SHADOW_ROOM_PX}px -${SHADOW_ROOM_PX}px ${u * travel}px -${SHADOW_ROOM_PX}px);`,
  };
};

export const emerge = (node: HTMLElement) => throughTheSlot(node, EMERGE_MS);

export const sink = (node: HTMLElement) => throughTheSlot(node, SINK_MS);
