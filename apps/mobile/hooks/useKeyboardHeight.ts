import {
  KeyboardState,
  useAnimatedKeyboard,
  useAnimatedReaction,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useKeyboardCeiling } from "@/hooks/useKeyboardCeiling";

const NO_TARGET = -1;
const RISE_SHARPNESS = 11.2;
const RISE_SETTLED = 1 - (1 + RISE_SHARPNESS) * Math.exp(-RISE_SHARPNESS);

const keyboardRiseCurve = (time: number) => {
  "worklet";
  const spring = RISE_SHARPNESS * time;

  return (1 - (1 + spring) * Math.exp(-spring)) / RISE_SETTLED;
};

const KEYBOARD_RISE = { duration: 400, easing: keyboardRiseCurve };

export const useTrackedKeyboard = () => {
  const keyboard = useAnimatedKeyboard();
  const ceiling = useKeyboardCeiling();
  const height = useSharedValue(0);
  const opening = useSharedValue(NO_TARGET);

  useAnimatedReaction(
    () => ({ state: keyboard.state.value, raw: keyboard.height.value, cap: ceiling.value }),
    ({ state, raw, cap }) => {
      const target = opening.get();

      if (state === KeyboardState.OPENING) {
        if (Math.abs(raw - target) < 1) return;

        opening.set(raw);
        height.set(
          withTiming(raw, KEYBOARD_RISE, (finished) => {
            if (finished) opening.set(NO_TARGET);
          }),
        );
        return;
      }
      if (state === KeyboardState.OPEN && Math.abs(raw - target) < 1) return;

      opening.set(NO_TARGET);
      height.set(Math.min(raw, cap));
    },
  );

  return { state: keyboard.state, height };
};

export const useKeyboardHeight = () => useTrackedKeyboard().height;
