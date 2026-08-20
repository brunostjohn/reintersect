import type { Attachment } from "svelte/attachments";

const SHIMMER_KEYFRAMES = "tw-shimmer";

const isShimmerAnimation = (animation: Animation): animation is CSSAnimation =>
  "animationName" in animation && (animation as CSSAnimation).animationName === SHIMMER_KEYFRAMES;

export const syncShimmerPhase: Attachment<HTMLElement> = (node) => {
  if (typeof node.getAnimations !== "function") return;

  const sync = () => {
    for (const animation of node.getAnimations({ subtree: true })) {
      if (isShimmerAnimation(animation)) animation.startTime = 0;
    }
  };

  sync();
  node.addEventListener("animationstart", sync);

  return () => node.removeEventListener("animationstart", sync);
};
