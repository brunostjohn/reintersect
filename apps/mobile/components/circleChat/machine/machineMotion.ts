import { Easing, FadeIn, FadeOut, Keyframe, ReduceMotion } from "react-native-reanimated";
import {
  ARRIVAL_EASE,
  ARRIVAL_REDUCED_MOTION_MS,
  MATERIALISE_FROM_SCALE,
} from "@/components/chat/model/chatArrival";

export const MACHINE_EASE = Easing.bezier(...ARRIVAL_EASE);
export const REVEAL_MS = 200;
export const NUDGE_STATE_MS = 160;
export const NUDGE_STATE_DELAY_MS = 80;
export const NUDGE_SETTLE_SCALE = 0.97;
export const CHIP_FROM_SCALE = MATERIALISE_FROM_SCALE;
export const CHIP_REDUCED_MS = ARRIVAL_REDUCED_MOTION_MS;

const NUDGE_ARRIVE_MS = 240;
const NUDGE_LEAVE_MS = 180;
const NUDGE_REDUCED_MS = 160;
const NUDGE_RISE_PX = 8;
const NUDGE_ARRIVE_SCALE = 0.97;
const NUDGE_DROP_PX = 4;
const NUDGE_LEAVE_SCALE = 0.98;

const NUDGE_ARRIVE = new Keyframe({
  0: { opacity: 0, transform: [{ translateY: NUDGE_RISE_PX }, { scale: NUDGE_ARRIVE_SCALE }] },
  100: { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }], easing: MACHINE_EASE },
}).duration(NUDGE_ARRIVE_MS);

const NUDGE_LEAVE = new Keyframe({
  0: { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }] },
  100: {
    opacity: 0,
    transform: [{ translateY: NUDGE_DROP_PX }, { scale: NUDGE_LEAVE_SCALE }],
    easing: MACHINE_EASE,
  },
}).duration(NUDGE_LEAVE_MS);

const NUDGE_REDUCED_ARRIVE = FadeIn.duration(NUDGE_REDUCED_MS).reduceMotion(ReduceMotion.Never);
const NUDGE_REDUCED_LEAVE = FadeOut.duration(NUDGE_REDUCED_MS).reduceMotion(ReduceMotion.Never);

export const nudgeArrive = (reduceMotion: boolean) =>
  reduceMotion ? NUDGE_REDUCED_ARRIVE : NUDGE_ARRIVE;

export const nudgeLeave = (reduceMotion: boolean) =>
  reduceMotion ? NUDGE_REDUCED_LEAVE : NUDGE_LEAVE;

export const nudgeReveal = FadeIn.duration(REVEAL_MS).easing(MACHINE_EASE);
