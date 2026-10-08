import type { KeyboardEvent } from "react-native";
import { useEffect, useRef } from "react";
import { Dimensions, Keyboard, Platform } from "react-native";
import { useSharedValue, withTiming } from "react-native-reanimated";

const FOLLOWS_FRAME_EVENTS = Platform.OS === "ios";

const keyboardClosingCurve = (time: number) => {
  "worklet";
  return (
    1 -
    (1 - time) ** 5.65 -
    2.74 * time * (1 - time) ** 8.38 -
    0.93 * time ** 2 * (1 - time) ** 3.29
  );
};

const KEYBOARD_CLOSING = { duration: 496, easing: keyboardClosingCurve };

const visibleKeyboardHeight = ({ endCoordinates }: KeyboardEvent) => {
  if (endCoordinates.height <= 0 || endCoordinates.width <= 0) return 0;
  const windowHeight = Dimensions.get("window").height;
  return Math.min(Math.max(windowHeight - endCoordinates.screenY, 0), endCoordinates.height);
};

export const useKeyboardCeiling = () => {
  const ceiling = useSharedValue(FOLLOWS_FRAME_EVENTS ? 0 : Number.POSITIVE_INFINITY);
  const targetRef = useRef(0);

  useEffect(() => {
    if (!FOLLOWS_FRAME_EVENTS) return;

    const settle = (height: number, duration: number) => {
      if (targetRef.current === height) return;
      const falling = height < targetRef.current;
      targetRef.current = height;
      ceiling.value = falling && duration > 0 ? withTiming(height, KEYBOARD_CLOSING) : height;
    };
    const follow = (event: KeyboardEvent) => settle(visibleKeyboardHeight(event), event.duration);
    const close = (event: KeyboardEvent) => settle(0, event.duration);

    const subscriptions = [
      Keyboard.addListener("keyboardWillShow", follow),
      Keyboard.addListener("keyboardDidShow", follow),
      Keyboard.addListener("keyboardWillChangeFrame", follow),
      Keyboard.addListener("keyboardDidChangeFrame", follow),
      Keyboard.addListener("keyboardWillHide", close),
      Keyboard.addListener("keyboardDidHide", close),
    ];

    return () => {
      for (const subscription of subscriptions) subscription.remove();
    };
  }, [ceiling]);

  return ceiling;
};
