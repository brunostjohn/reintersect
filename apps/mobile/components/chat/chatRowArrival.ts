import type { RowArrivalMotion } from "@/components/chat/model/rowArrivals";
import { Easing, FadeIn, FadeInDown, ReduceMotion } from "react-native-reanimated";
import { ARRIVAL_REDUCED_MOTION_MS } from "@/components/chat/model/chatArrival";

const OWN_ARRIVAL_MS = 260;
const OWN_ARRIVAL_RISE = 14;
const OWN_ARRIVAL_DAMPING = 0.9;
const PEER_ARRIVAL_MS = 200;
const PEER_ARRIVAL_RISE = 6;

const OWN_ARRIVAL = FadeInDown.springify(OWN_ARRIVAL_MS)
  .dampingRatio(OWN_ARRIVAL_DAMPING)
  .withInitialValues({ opacity: 0, transform: [{ translateY: OWN_ARRIVAL_RISE }] });

const PEER_ARRIVAL = FadeInDown.duration(PEER_ARRIVAL_MS)
  .easing(Easing.out(Easing.cubic))
  .withInitialValues({ opacity: 0, transform: [{ translateY: PEER_ARRIVAL_RISE }] });

const REDUCED_ARRIVAL = FadeIn.duration(ARRIVAL_REDUCED_MOTION_MS).reduceMotion(ReduceMotion.Never);

export const arrivalEntering = ({ kind, playing }: RowArrivalMotion, reduceMotion: boolean) => {
  if (!playing) return undefined;
  if (reduceMotion) return REDUCED_ARRIVAL;

  return kind === "own" ? OWN_ARRIVAL : PEER_ARRIVAL;
};
