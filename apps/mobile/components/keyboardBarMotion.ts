import type { KeyboardEvent } from "react-native";
import type { SharedValue } from "react-native-reanimated";
import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Dimensions, Keyboard } from "react-native";
import {
  KeyboardState,
  makeMutable,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN, scheduleOnUI } from "react-native-worklets";
import { PRESENCE_EASE, PRESENCE_FAST_MS } from "@/components/native/presenceMotion";
import { useTrackedKeyboard } from "@/hooks/useKeyboardHeight";

export const KEYBOARD_GAP = 8;
const FALLBACK_KEYBOARD_SPAN = 320;

export const keyboardSpan = makeMutable(0);
export const lastKeyboardSpan = { height: 0 };
export const barDocked = makeMutable(false);

export const openKeyboardHeight = ({ endCoordinates }: KeyboardEvent) =>
  Math.min(
    Math.max(Dimensions.get("window").height - endCoordinates.screenY, 0),
    endCoordinates.height,
  );

export interface KeyboardBarMotion {
  readonly space: number;
  readonly bottomInset: number;
  readonly keyboardState: SharedValue<KeyboardState>;
  readonly keyboardHeight: SharedValue<number>;
  readonly progress: SharedValue<number>;
  readonly shown: SharedValue<number>;
  readonly revealFrom: SharedValue<number>;
  readonly docked: SharedValue<number>;
  readonly arrival: SharedValue<number>;
}

export const keyboardBarRise = ({ progress, shown, revealFrom }: KeyboardBarMotion) => {
  "worklet";
  const from = revealFrom.get();

  if (from < 0 || from >= 1) return Math.min(progress.get(), shown.get());

  return Math.min(1, Math.max(0, (progress.get() - from) / (1 - from)));
};

export const keyboardBarTranslate = (motion: KeyboardBarMotion) => {
  "worklet";
  const { space, bottomInset, keyboardHeight, docked } = motion;
  const rise = keyboardBarRise(motion);
  const keyboard = keyboardHeight.get();
  const dock = docked.get();
  const riding = Math.min(space, bottomInset - KEYBOARD_GAP - keyboard + space * (1 - rise));
  const resting = space * (1 - dock) - dock * Math.max(0, keyboard - bottomInset + KEYBOARD_GAP);

  return Math.min(riding, resting);
};

export const keyboardBarLift = (motion: KeyboardBarMotion) => {
  "worklet";
  return motion.space - keyboardBarTranslate(motion);
};

const keyboardMoving = (state: KeyboardState) => {
  "worklet";
  return state === KeyboardState.OPENING || state === KeyboardState.CLOSING;
};

interface KeyboardBarMotionOptions {
  readonly space: number;
  readonly arriving?: boolean;
}

export const useKeyboardBarMotion = ({ space, arriving = false }: KeyboardBarMotionOptions) => {
  const insets = useSafeAreaInsets();
  const tracked = useTrackedKeyboard();
  const awaitingSpan = useRef(arriving && lastKeyboardSpan.height === 0);
  const arrival = useSharedValue(arriving ? lastKeyboardSpan.height || FALLBACK_KEYBOARD_SPAN : 0);
  const shown = useSharedValue(arriving ? 1 : 0);
  const revealFrom = useSharedValue(-1);
  const docked = useSharedValue(0);
  const keyboardHeight = useDerivedValue(() => Math.max(tracked.height.get(), arrival.get()));
  const progress = useDerivedValue(() => {
    const span = keyboardSpan.get() > 0 ? keyboardSpan.get() : FALLBACK_KEYBOARD_SPAN;

    return Math.min(1, keyboardHeight.get() / span);
  });
  const bottomInset = Math.max(insets.bottom, KEYBOARD_GAP);

  useAnimatedReaction(
    () => {
      const state = tracked.state.get();
      const caught = tracked.height.get() >= arrival.get() - 1;

      return state === KeyboardState.CLOSING || (state === KeyboardState.OPEN && caught);
    },
    (tracking) => {
      if (tracking && arrival.get() > 0) arrival.set(0);
    },
  );

  useEffect(() => {
    if (!awaitingSpan.current) return;

    const subscription = Keyboard.addListener("keyboardWillShow", (event) => {
      const height = openKeyboardHeight(event);

      awaitingSpan.current = false;
      subscription.remove();
      scheduleOnUI(() => {
        "worklet";
        const state = tracked.state.get();

        if (state === KeyboardState.OPEN || state === KeyboardState.CLOSING) return;

        arrival.set(withTiming(height, { duration: PRESENCE_FAST_MS, easing: PRESENCE_EASE }));
      });
    });

    return () => subscription.remove();
  }, [arrival, tracked.state]);

  return useMemo(
    (): KeyboardBarMotion => ({
      space,
      bottomInset,
      keyboardState: tracked.state,
      keyboardHeight,
      progress,
      shown,
      revealFrom,
      docked,
      arrival,
    }),
    [
      space,
      bottomInset,
      tracked.state,
      keyboardHeight,
      progress,
      shown,
      revealFrom,
      docked,
      arrival,
    ],
  );
};

export const releaseKeyboardArrival = ({ arrival, keyboardState, shown }: KeyboardBarMotion) => {
  scheduleOnUI(() => {
    "worklet";
    if (arrival.get() === 0) return;

    arrival.set(0);
    if (keyboardState.get() !== KeyboardState.OPEN) shown.set(0);
  });
};

const ScreenKeyboardMotionContext = createContext<KeyboardBarMotion | null>(null);

export const ScreenKeyboardMotionProvider = ScreenKeyboardMotionContext.Provider;

export const useScreenKeyboardMotion = () => useContext(ScreenKeyboardMotionContext);

const keyboardLiftOf = (motion: KeyboardBarMotion | null) => {
  "worklet";
  return motion === null ? 0 : keyboardBarLift(motion);
};

export const useKeyboardLiftStyle = (
  motion: KeyboardBarMotion | null,
  offset?: SharedValue<number>,
) =>
  useAnimatedStyle(() => ({
    transform: [{ translateY: (offset?.get() ?? 0) - keyboardLiftOf(motion) }],
  }));

export const useSettledKeyboardLift = (motion: KeyboardBarMotion | null) => {
  const [lift, setLift] = useState(0);

  useAnimatedReaction(
    () => {
      if (motion === null || keyboardMoving(motion.keyboardState.get())) return null;

      return Math.round(keyboardBarLift(motion));
    },
    (next, previous) => {
      if (next !== null && next !== previous) scheduleOnRN(setLift, next);
    },
  );

  return lift;
};
