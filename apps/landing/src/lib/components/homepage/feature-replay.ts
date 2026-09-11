import type { Attachment } from "svelte/attachments";

const REPLAY_ATTRIBUTE = "data-replay";
const REPLAY_ANIMATION_PREFIX = "ft-";
const SHIMMER_SELECTOR = ".ft-shimmer";
const SHIMMER_BAND_PX = 180;
const SHIMMER_SPEED_PX_PER_MS = 0.2;

const isReplayAnimation = (animation: Animation) =>
  "animationName" in animation &&
  typeof animation.animationName === "string" &&
  animation.animationName.startsWith(REPLAY_ANIMATION_PREFIX);

const paceShimmers = (art: HTMLElement) => {
  for (const shimmer of art.querySelectorAll<HTMLElement>(SHIMMER_SELECTOR)) {
    const duration = Math.round((shimmer.offsetWidth + SHIMMER_BAND_PX) / SHIMMER_SPEED_PX_PER_MS);
    shimmer.style.setProperty("--ft-shimmer-duration", `${duration}ms`);
  }
};

export const shimmerPacing: Attachment<HTMLElement> = (art) => {
  const observer = new ResizeObserver(() => paceShimmers(art));
  observer.observe(art);

  return () => observer.disconnect();
};

export const beginReplay = (event: PointerEvent) => {
  if (event.pointerType === "touch") return;

  const card = event.currentTarget;
  if (!(card instanceof HTMLElement)) return;
  if (card.hasAttribute(REPLAY_ATTRIBUTE)) return;

  card.setAttribute(REPLAY_ATTRIBUTE, "");
};

export const releaseReplay = (event: PointerEvent) => {
  const card = event.currentTarget;
  if (!(card instanceof HTMLElement)) return;
  if (!card.hasAttribute(REPLAY_ATTRIBUTE)) return;

  const finished = card
    .getAnimations({ subtree: true })
    .filter(isReplayAnimation)
    .map((animation) => animation.finished);

  void Promise.allSettled(finished).then(() => card.removeAttribute(REPLAY_ATTRIBUTE));
};
