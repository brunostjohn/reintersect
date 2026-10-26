import { prefersReducedMotion } from "svelte/motion";

export const SETTLE_MS = 200;

const EASE_OUT = (t: number) => 1 - (1 - t) ** 3;

interface SettleOptions {
  readonly duration?: number;
  readonly rise?: number;
}

export const settle = (_node: Element, { duration = SETTLE_MS, rise = 4 }: SettleOptions = {}) => {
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
