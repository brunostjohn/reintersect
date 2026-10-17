import { FadeInDown } from "react-native-reanimated";
import { presenceFadeIn } from "@/components/native/presenceMotion";

const SETTLE_MS = 220;
const SETTLE_RISE = 4;

export const HOME_SETTLE = FadeInDown.duration(SETTLE_MS).withInitialValues({
  opacity: 0,
  transform: [{ translateY: SETTLE_RISE }],
});

export const homeSettle = (reduceMotion: boolean) =>
  reduceMotion ? presenceFadeIn(true) : HOME_SETTLE;
