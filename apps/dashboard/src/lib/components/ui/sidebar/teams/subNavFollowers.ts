export const SUB_NAV_MOTION_MS = 200;

export const SUB_NAV_FADE_MS = 150;

export const SUB_NAV_EASE = "cubic-bezier(0.23, 1, 0.32, 1)";

const SCROLL_ROOT = '[data-sidebar="content"]';

const FOLLOWER_TIMING: KeyframeAnimationOptions = {
  duration: SUB_NAV_MOTION_MS,
  easing: SUB_NAV_EASE,
  fill: "forwards",
};

interface FollowerMotion {
  readonly animation: Animation;
  readonly from: number;
  readonly to: number;
}

export interface FollowerShift {
  readonly from: number;
  readonly to: number;
}

interface PlayOptions {
  readonly element: Element;
  readonly keyframes: Keyframe[];
  readonly timing: KeyframeAnimationOptions;
}

const motions = new WeakMap<Element, FollowerMotion>();

export const prefersReducedSubNavMotion = () =>
  globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;

export const playSubNavMotion = ({ element, keyframes, timing }: PlayOptions) => {
  if (typeof element.animate !== "function") return undefined;

  const animation: Animation | undefined = element.animate(keyframes, timing);

  if (animation?.finished instanceof Promise) return animation;

  animation?.cancel?.();

  return undefined;
};

export const easedProgress = (animation: Animation) =>
  animation.effect?.getComputedTiming().progress ?? 1;

const translate = (offset: number): Keyframe => ({ transform: `translateY(${offset}px)` });

const siblingsAfter = (node: Element) => {
  const siblings = Array.from(node.parentElement?.children ?? []);

  return siblings.slice(siblings.indexOf(node) + 1);
};

const ancestorsBelow = (node: Element, root: Element): ReadonlyArray<Element> =>
  node === root || node.parentElement === null
    ? []
    : [node, ...ancestorsBelow(node.parentElement, root)];

export const subNavFollowers = (row: Element) => {
  const root = row.closest(SCROLL_ROOT);

  return root === null ? [] : ancestorsBelow(row, root).flatMap(siblingsAfter);
};

const offsetOf = (element: Element) => {
  const motion = motions.get(element);

  if (motion === undefined) return { now: 0, target: 0 };

  return {
    now: motion.from + (motion.to - motion.from) * easedProgress(motion.animation),
    target: motion.to,
  };
};

const settle = (element: Element, animation: Animation) => {
  const motion = motions.get(element);

  if (motion?.animation !== animation || motion.to !== 0) return;

  animation.cancel();
  motions.delete(element);
};

const move = (element: Element, { from, to }: FollowerShift) => {
  motions.get(element)?.animation.cancel();
  motions.delete(element);

  if (from === 0 && to === 0) return;

  const animation = playSubNavMotion({
    element,
    keyframes: [translate(from), translate(to)],
    timing: FOLLOWER_TIMING,
  });

  if (animation === undefined) return;

  motions.set(element, { animation, from, to });
  void animation.finished.then(
    () => settle(element, animation),
    () => undefined,
  );
};

export const shiftFollowers = (followers: ReadonlyArray<Element>, shift: FollowerShift) => {
  for (const element of followers) {
    const offset = offsetOf(element);

    move(element, { from: offset.now + shift.from, to: offset.target + shift.to });
  }
};

export const rebaseFollowers = (followers: ReadonlyArray<Element>, delta: number) => {
  for (const element of followers) {
    const motion = motions.get(element);
    const effect = motion?.animation.effect;

    if (motion === undefined || !(effect instanceof KeyframeEffect)) continue;

    const next = { animation: motion.animation, from: motion.from + delta, to: motion.to + delta };

    effect.setKeyframes([translate(next.from), translate(next.to)]);
    motions.set(element, next);

    if (motion.animation.playState === "finished") settle(element, motion.animation);
  }
};

export const stopFollowers = (followers: ReadonlyArray<Element>) => {
  for (const element of followers) {
    motions.get(element)?.animation.cancel();
    motions.delete(element);
  }
};
