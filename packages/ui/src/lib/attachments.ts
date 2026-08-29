import type { Attachment } from "svelte/attachments";

const SHIMMER_KEYFRAMES = "tw-shimmer";

const isShimmerAnimation = (animation: Animation): animation is CSSAnimation =>
  "animationName" in animation && (animation as CSSAnimation).animationName === SHIMMER_KEYFRAMES;

const phaseShimmerAnimations = (node: HTMLElement, phase: (animation: Animation) => void) => {
  if (typeof node.getAnimations !== "function") return;

  const sync = () => {
    for (const animation of node.getAnimations({ subtree: true })) {
      if (isShimmerAnimation(animation)) phase(animation);
    }
  };

  sync();
  node.addEventListener("animationstart", sync);

  return () => node.removeEventListener("animationstart", sync);
};

export const syncShimmerPhase: Attachment<HTMLElement> = (node) =>
  phaseShimmerAnimations(node, (animation) => {
    animation.startTime = 0;
  });

export const startShimmerSweep: Attachment<HTMLElement> = (node) =>
  phaseShimmerAnimations(node, (animation) => {
    const duration = animation.effect?.getComputedTiming().duration;

    if (typeof duration !== "number") return;

    animation.currentTime = duration / 2;
  });
