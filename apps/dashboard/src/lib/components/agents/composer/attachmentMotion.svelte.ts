import type { TransitionConfig } from "svelte/transition";
import { cubicOut } from "svelte/easing";
import { prefersReducedMotion } from "svelte/motion";
import { makeEaseSampler } from "$lib/motion/smokyDissolve";

export const ATTACHMENT_ARRIVE_MS = 260;
export const ATTACHMENT_LEAVE_MS = 200;
export const ATTACHMENT_COLLAPSE_MS = 160;
export const ATTACHMENT_REDUCED_MOTION_MS = 120;

const ARRIVE_STAGGER_MS = 30;
const MAX_STAGGERED_ARRIVALS = 5;
const ARRIVE_SCALE_FROM = 0.86;
const ARRIVE_BLUR_PX = 4;
const LEAVE_FADE_RATIO = 0.6;
const LEAVE_COLLAPSE_START = 0.6;
const LEAVE_COLLAPSE_RATIO = 0.4;
const LEAVE_BLUR_PX = 6;
const LEAVE_SCALE_DELTA = 0.08;

const ARRIVE_EASE = makeEaseSampler("cubic-bezier(0.16, 1, 0.3, 1)");

export interface AttachmentArriveParams {
  readonly index?: number;
}

export interface AttachmentLeaveParams {
  readonly contentHidden?: boolean;
}

export const attachmentArrive = (
  _node: HTMLElement,
  { index = 0 }: AttachmentArriveParams = {},
): TransitionConfig => {
  if (prefersReducedMotion.current) {
    return {
      duration: ATTACHMENT_REDUCED_MOTION_MS,
      easing: cubicOut,
      css: (t) => `opacity: ${t};`,
    };
  }

  return {
    duration: ATTACHMENT_ARRIVE_MS,
    delay: Math.min(index, MAX_STAGGERED_ARRIVALS) * ARRIVE_STAGGER_MS,
    easing: ARRIVE_EASE,
    css: (t, u) =>
      `opacity: ${t}; transform: scale(${1 - (1 - ARRIVE_SCALE_FROM) * u}); filter: blur(${u * ARRIVE_BLUR_PX}px);`,
  };
};

export const attachmentLeave = (
  node: HTMLElement,
  { contentHidden = false }: AttachmentLeaveParams = {},
): TransitionConfig => {
  const width = node.offsetWidth;

  if (prefersReducedMotion.current) {
    return {
      duration: ATTACHMENT_REDUCED_MOTION_MS,
      easing: cubicOut,
      css: (t) => `width: ${width * t}px; min-width: 0; overflow: hidden; opacity: ${t};`,
    };
  }

  if (contentHidden) {
    return {
      duration: ATTACHMENT_COLLAPSE_MS,
      easing: cubicOut,
      css: (t) => `width: ${width * t}px; min-width: 0; overflow: hidden;`,
    };
  }

  return {
    duration: ATTACHMENT_LEAVE_MS,
    easing: cubicOut,
    css: (t) => {
      const exit = 1 - t;
      const fade = Math.min(exit / LEAVE_FADE_RATIO, 1);
      const collapse = Math.max(0, (exit - LEAVE_COLLAPSE_START) / LEAVE_COLLAPSE_RATIO);

      return `width: ${width * (1 - collapse)}px; min-width: 0; overflow: hidden; opacity: ${1 - fade}; filter: blur(${fade * LEAVE_BLUR_PX}px); transform: scale(${1 - fade * LEAVE_SCALE_DELTA});`;
    },
  };
};
