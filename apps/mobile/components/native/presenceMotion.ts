import { Easing, FadeIn, FadeOut, Keyframe, ReduceMotion } from "react-native-reanimated";
import { ARRIVAL_EASE } from "@/components/chat/model/chatArrival";
import { PRESENCE_FAST_MS, PRESENCE_MS, PRESENCE_SLOW_MS } from "./presenceTiming";

export { PRESENCE_FAST_MS, PRESENCE_MS, PRESENCE_SLOW_MS };

export const PRESENCE_EASE = Easing.bezier(...ARRIVAL_EASE);

const RISE_PX = 6;
const FROM_SCALE = 0.96;
const POP_FROM_SCALE = 0.9;

const REDUCED_IN = FadeIn.duration(PRESENCE_FAST_MS).reduceMotion(ReduceMotion.Never);
const REDUCED_OUT = FadeOut.duration(PRESENCE_FAST_MS).reduceMotion(ReduceMotion.Never);

const FADE_IN = {
  [PRESENCE_FAST_MS]: FadeIn.duration(PRESENCE_FAST_MS).easing(PRESENCE_EASE),
  [PRESENCE_MS]: FadeIn.duration(PRESENCE_MS).easing(PRESENCE_EASE),
  [PRESENCE_SLOW_MS]: FadeIn.duration(PRESENCE_SLOW_MS).easing(PRESENCE_EASE),
};

const FADE_OUT = FadeOut.duration(PRESENCE_FAST_MS).easing(PRESENCE_EASE);

const RISE_IN = new Keyframe({
  0: { opacity: 0, transform: [{ translateY: RISE_PX }, { scale: FROM_SCALE }] },
  100: { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }], easing: PRESENCE_EASE },
}).duration(PRESENCE_MS);

const SINK_OUT = new Keyframe({
  0: { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }] },
  100: {
    opacity: 0,
    transform: [{ translateY: RISE_PX / 2 }, { scale: FROM_SCALE }],
    easing: PRESENCE_EASE,
  },
}).duration(PRESENCE_FAST_MS);

const scaleInFor = (duration: number) =>
  new Keyframe({
    0: { opacity: 0, transform: [{ scale: POP_FROM_SCALE }] },
    100: { opacity: 1, transform: [{ scale: 1 }], easing: PRESENCE_EASE },
  }).duration(duration);

const SCALE_IN = {
  [PRESENCE_FAST_MS]: scaleInFor(PRESENCE_FAST_MS),
  [PRESENCE_MS]: scaleInFor(PRESENCE_MS),
  [PRESENCE_SLOW_MS]: scaleInFor(PRESENCE_SLOW_MS),
};

export type PresenceDuration =
  | typeof PRESENCE_FAST_MS
  | typeof PRESENCE_MS
  | typeof PRESENCE_SLOW_MS;

export const presenceFadeIn = (reduceMotion: boolean, duration: PresenceDuration = PRESENCE_MS) =>
  reduceMotion ? REDUCED_IN : FADE_IN[duration];

export const presenceFadeOut = (reduceMotion: boolean) => (reduceMotion ? REDUCED_OUT : FADE_OUT);

export const presenceRiseIn = (reduceMotion: boolean) => (reduceMotion ? REDUCED_IN : RISE_IN);

export const presenceSinkOut = (reduceMotion: boolean) => (reduceMotion ? REDUCED_OUT : SINK_OUT);

export const presenceScaleIn = (
  reduceMotion: boolean,
  duration: PresenceDuration = PRESENCE_FAST_MS,
) => (reduceMotion ? REDUCED_IN : SCALE_IN[duration]);

interface SlideKeyframeOptions {
  readonly from: number;
  readonly to: number;
  readonly duration: PresenceDuration;
}

const slideKeyframe = ({ from, to, duration }: SlideKeyframeOptions) =>
  new Keyframe({
    0: { transform: [{ translateY: from }] },
    100: { transform: [{ translateY: to }], easing: PRESENCE_EASE },
  }).duration(duration);

export const presenceSlideIn = (reduceMotion: boolean, distance: number) =>
  reduceMotion ? undefined : slideKeyframe({ from: distance, to: 0, duration: PRESENCE_SLOW_MS });

export const presenceSlideOut = (reduceMotion: boolean, distance: number) =>
  reduceMotion ? undefined : slideKeyframe({ from: 0, to: distance, duration: PRESENCE_MS });

const BADGE_FROM_SCALE = 0.6;

const BADGE_IN = new Keyframe({
  0: { opacity: 0, transform: [{ scale: BADGE_FROM_SCALE }] },
  100: { opacity: 1, transform: [{ scale: 1 }], easing: PRESENCE_EASE },
}).duration(PRESENCE_FAST_MS);

const BADGE_OUT = new Keyframe({
  0: { opacity: 1, transform: [{ scale: 1 }] },
  100: { opacity: 0, transform: [{ scale: BADGE_FROM_SCALE }], easing: PRESENCE_EASE },
}).duration(PRESENCE_FAST_MS);

export const presenceBadgeIn = (reduceMotion: boolean) => (reduceMotion ? REDUCED_IN : BADGE_IN);

export const presenceBadgeOut = (reduceMotion: boolean) => (reduceMotion ? REDUCED_OUT : BADGE_OUT);
