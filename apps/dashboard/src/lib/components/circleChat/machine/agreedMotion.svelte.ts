import type { TransitionConfig } from "svelte/transition";
import { prefersReducedMotion } from "svelte/motion";
import { makeEaseSampler } from "$lib/motion/smokyDissolve";

const ARRIVE_MS = 240;
const LEAVE_MS = 180;
const REVEAL_MS = 200;
const STATE_MS = 160;
const STATE_DELAY_MS = 80;
const REDUCED_MS = 160;

const ARRIVE_RISE_PX = 8;
const ARRIVE_SCALE = 0.97;
const ARRIVE_BLUR_PX = 6;
const LEAVE_DROP_PX = 4;
const LEAVE_SCALE = 0.98;
const LEAVE_BLUR_PX = 4;
const REVEAL_BLUR_PX = 3;

const EASE_OUT_CURVE = "cubic-bezier(0.23, 1, 0.32, 1)";

const easeOut = makeEaseSampler(EASE_OUT_CURVE);

interface MaterialOptions {
  readonly shift: number;
  readonly scale: number;
  readonly blur: number;
}

const material =
  ({ shift, scale, blur }: MaterialOptions) =>
  (t: number, u: number) =>
    `opacity: ${t}; transform: translate3d(0, ${u * shift}px, 0) scale(${1 - u * (1 - scale)}); filter: blur(${u * blur}px);`;

const fade = (t: number) => `opacity: ${t};`;

const softFocus = (t: number, u: number) => `opacity: ${t}; filter: blur(${u * REVEAL_BLUR_PX}px);`;

const reduced = (): TransitionConfig => ({ duration: REDUCED_MS, easing: easeOut, css: fade });

export const nudgeArrive = (_node: Element): TransitionConfig => {
  if (prefersReducedMotion.current) return reduced();

  return {
    duration: ARRIVE_MS,
    easing: easeOut,
    css: material({ shift: ARRIVE_RISE_PX, scale: ARRIVE_SCALE, blur: ARRIVE_BLUR_PX }),
  };
};

export const nudgeLeave = (_node: Element): TransitionConfig => {
  if (prefersReducedMotion.current) return reduced();

  return {
    duration: LEAVE_MS,
    easing: easeOut,
    css: material({ shift: LEAVE_DROP_PX, scale: LEAVE_SCALE, blur: LEAVE_BLUR_PX }),
  };
};

export const blurReveal = (_node: Element): TransitionConfig => {
  if (prefersReducedMotion.current) return reduced();

  return { duration: REVEAL_MS, easing: easeOut, css: softFocus };
};

export const nudgeStateIn = (_node: Element): TransitionConfig => ({
  delay: STATE_DELAY_MS,
  duration: STATE_MS,
  easing: easeOut,
  css: prefersReducedMotion.current ? fade : softFocus,
});

export const nudgeStateOut = (_node: Element): TransitionConfig => ({
  duration: STATE_MS,
  easing: easeOut,
  css: fade,
});

// i18n-ignore: CSS transition value
const STATE_FADE = `opacity ${STATE_MS}ms ${EASE_OUT_CURVE}, visibility ${STATE_MS}ms`;
// i18n-ignore: CSS transition value
const STATE_SETTLE = `${STATE_FADE}, transform ${STATE_MS}ms ${EASE_OUT_CURVE}, filter ${STATE_MS}ms ${EASE_OUT_CURVE}`;

export const nudgeStateTransition = () =>
  prefersReducedMotion.current ? STATE_FADE : STATE_SETTLE;
