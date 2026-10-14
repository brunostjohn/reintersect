import { prefersReducedMotion } from "svelte/motion";
import { crossfade } from "svelte/transition";

const EASE_OUT = (t: number) => 1 - (1 - t) ** 3;

const MOVE_EASE = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

interface SettleOptions {
  readonly duration?: number;
  readonly rise?: number;
}

export const settle = (_node: Element, { duration = 200, rise = 4 }: SettleOptions = {}) => {
  const still = prefersReducedMotion.current;

  return {
    duration: still ? 140 : duration,
    easing: EASE_OUT,
    css: (t: number) => {
      const away = 1 - t;

      if (still) return `opacity: ${t}`;

      return `opacity: ${t}; filter: blur(${away * 3}px); transform: translateY(${away * rise}px)`;
    },
  };
};

export const [sendStack, receiveStack] = crossfade({
  duration: (distance) => (prefersReducedMotion.current ? 0 : Math.min(420, 180 + distance / 4)),
  easing: MOVE_EASE,
  fallback: (node) => settle(node),
});
