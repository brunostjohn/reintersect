import { KeyboardState, useAnimatedKeyboard, useDerivedValue } from "react-native-reanimated";
import { useKeyboardCeiling } from "@/hooks/useKeyboardCeiling";

export const useKeyboardHeight = () => {
  const keyboard = useAnimatedKeyboard();
  const ceiling = useKeyboardCeiling();

  return useDerivedValue(() =>
    keyboard.state.value === KeyboardState.OPENING
      ? keyboard.height.value
      : Math.min(keyboard.height.value, ceiling.value),
  );
};
