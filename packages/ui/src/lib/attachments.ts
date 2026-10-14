import type { Attachment } from "svelte/attachments";

const SHIMMER_KEYFRAMES = new Set(["tw-shimmer", "tw-shimmer-slide"]);
const SHIMMER_MS = 2000;

const phaseShimmer = (node: HTMLElement, delayFor: () => number) => {
  const apply = () => node.style.setProperty("--shimmer-delay", `${delayFor()}ms`);

  const reapply = (event: AnimationEvent) => {
    if (event.target === node && SHIMMER_KEYFRAMES.has(event.animationName)) apply();
  };

  apply();
  node.addEventListener("animationstart", reapply);

  return () => {
    node.removeEventListener("animationstart", reapply);
    node.style.removeProperty("--shimmer-delay");
  };
};

export const syncShimmerPhase: Attachment<HTMLElement> = (node) =>
  phaseShimmer(node, () => -(performance.now() % SHIMMER_MS));

export const startShimmerSweep: Attachment<HTMLElement> = (node) =>
  phaseShimmer(node, () => -SHIMMER_MS / 2);
