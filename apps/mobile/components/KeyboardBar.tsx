import type { ReactNode } from "react";
import type { KeyboardEvent } from "react-native";
import type { KeyboardBarMotion } from "./keyboardBarMotion";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { Keyboard, Platform, View } from "react-native";
import Animated, {
  KeyboardState,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { scheduleOnRN, scheduleOnUI } from "react-native-worklets";
import {
  PRESENCE_EASE,
  PRESENCE_FAST_MS,
  PRESENCE_SLOW_MS,
} from "@/components/native/presenceMotion";
import { useRevealStage } from "@/components/native/useRevealStage";
import {
  barDocked,
  KEYBOARD_GAP,
  keyboardBarRise,
  keyboardBarTranslate,
  keyboardSpan,
  lastKeyboardSpan,
  openKeyboardHeight,
  useKeyboardBarMotion,
  useScreenKeyboardMotion,
} from "./keyboardBarMotion";

const HARDWARE_KEYBOARD_GRACE_MS = 150;
const SHOW_EVENT = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
const HIDE_EVENT = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";

const BAR_FRAME = { bottom: 0, left: 0, position: "absolute", right: 0 } as const;
const ACCESSORY_FRAME = { left: 0, position: "absolute", right: 0, top: 0 } as const;

const followKeyboardSpan = (event: KeyboardEvent) => {
  const height = openKeyboardHeight(event);
  if (height <= 0) return;

  keyboardSpan.set(height);
  lastKeyboardSpan.height = height;
};

export const useKeyboardBarDocked = () => {
  const [docked, setDocked] = useState(() => barDocked.get());

  useAnimatedReaction(
    () => barDocked.get(),
    (next, previous) => {
      if (next !== previous) scheduleOnRN(setDocked, next);
    },
  );

  return docked;
};

export const useSoftKeyboardVisible = () => {
  const [visible, setVisible] = useState(() => Keyboard.isVisible());

  useEffect(() => {
    const subscriptions = [
      Keyboard.addListener(SHOW_EVENT, (event) => setVisible(openKeyboardHeight(event) > 0)),
      Keyboard.addListener(HIDE_EVENT, () => setVisible(false)),
    ];

    return () => {
      for (const subscription of subscriptions) subscription.remove();
    };
  }, []);

  return visible;
};

export const useKeyboardBarSlotInset = (space: number) => {
  const keyboardVisible = useSoftKeyboardVisible();
  const docked = useKeyboardBarDocked();

  return keyboardVisible || docked ? space : 0;
};

const KeyboardBarContext = createContext<KeyboardBarMotion | null>(null);

export const useKeyboardBarAccessory = () => useContext(KeyboardBarContext);

export interface KeyboardBarProps {
  readonly children: ReactNode;
  readonly accessorySpace?: number;
}

interface KeyboardBarViewProps {
  readonly motion: KeyboardBarMotion;
  readonly children: ReactNode;
}

const KeyboardBarView = ({ motion, children }: KeyboardBarViewProps) => {
  const style = useAnimatedStyle(() => ({
    transform: [{ translateY: keyboardBarTranslate(motion) }],
  }));

  useEffect(() => {
    const subscriptions = [
      Keyboard.addListener("keyboardWillShow", followKeyboardSpan),
      Keyboard.addListener("keyboardWillChangeFrame", followKeyboardSpan),
      Keyboard.addListener("keyboardDidShow", followKeyboardSpan),
    ];

    return () => {
      for (const subscription of subscriptions) subscription.remove();
    };
  }, []);

  return (
    <KeyboardBarContext value={motion.space === 0 ? null : motion}>
      <Animated.View style={[BAR_FRAME, style]} pointerEvents="box-none">
        {children}
      </Animated.View>
    </KeyboardBarContext>
  );
};

interface OwnedKeyboardBarProps {
  readonly space: number;
  readonly children: ReactNode;
}

const OwnedKeyboardBar = ({ space, children }: OwnedKeyboardBarProps) => {
  const motion = useKeyboardBarMotion({ space });

  return <KeyboardBarView motion={motion}>{children}</KeyboardBarView>;
};

export const KeyboardBar = ({ children, accessorySpace = 0 }: KeyboardBarProps) => {
  const screen = useScreenKeyboardMotion();

  return screen !== null && screen.space === accessorySpace ? (
    <KeyboardBarView motion={screen}>{children}</KeyboardBarView>
  ) : (
    <OwnedKeyboardBar space={accessorySpace}>{children}</OwnedKeyboardBar>
  );
};

interface KeyboardBarRevealOptions {
  readonly motion: KeyboardBarMotion;
  readonly shown: boolean;
  readonly reduceMotion: boolean;
}

const useHardwareKeyboardDock = ({ motion, shown, reduceMotion }: KeyboardBarRevealOptions) => {
  const { docked, keyboardHeight, bottomInset } = motion;
  const target = useSharedValue(0);

  useAnimatedReaction(
    () => target.get() === 1 && keyboardHeight.get() < bottomInset - KEYBOARD_GAP,
    (raised, previous) => {
      if (previous !== null && raised !== previous) barDocked.set(raised);
    },
    [bottomInset],
  );

  useEffect(() => {
    const settle = (next: boolean) => {
      const duration = next ? PRESENCE_FAST_MS : PRESENCE_SLOW_MS;

      target.set(next ? 1 : 0);
      docked.set(
        withTiming(next ? 1 : 0, { duration: reduceMotion ? 0 : duration, easing: PRESENCE_EASE }),
      );
    };

    if (!shown) {
      settle(false);
      return;
    }

    const pending = new Set<ReturnType<typeof setTimeout>>();
    const software = { showing: false };
    const cancel = () => {
      for (const timer of pending) clearTimeout(timer);
      pending.clear();
    };
    const dockUnlessKeyboard = (rising: boolean) => {
      cancel();
      pending.add(
        setTimeout(() => {
          const covered = rising && keyboardHeight.get() >= bottomInset - KEYBOARD_GAP;

          if (!(software.showing || covered)) settle(true);
        }, HARDWARE_KEYBOARD_GRACE_MS),
      );
    };
    const subscriptions = [
      Keyboard.addListener("keyboardWillShow", (event) => {
        if (openKeyboardHeight(event) <= 0) return;
        software.showing = true;
        cancel();
      }),
      Keyboard.addListener("keyboardWillHide", () => {
        software.showing = false;
        dockUnlessKeyboard(false);
      }),
    ];

    dockUnlessKeyboard(true);

    return () => {
      cancel();
      for (const subscription of subscriptions) subscription.remove();
    };
  }, [bottomInset, docked, keyboardHeight, reduceMotion, shown, target]);

  useEffect(
    () => () => {
      if (target.get() === 1) barDocked.set(false);
      target.set(0);
      docked.set(0);
    },
    [docked, target],
  );
};

const useToolbarReveal = ({ motion, shown, reduceMotion }: KeyboardBarRevealOptions) => {
  const { progress, keyboardState, revealFrom } = motion;
  const hideWhenClosed = useSharedValue(false);
  const settledOnce = useRef(false);

  useAnimatedReaction(
    () => {
      const from = revealFrom.get();

      return from >= 0 && progress.get() >= 1;
    },
    (risen) => {
      if (!risen) return;
      motion.shown.set(1);
      revealFrom.set(-1);
    },
  );

  useAnimatedReaction(
    () => hideWhenClosed.get() && progress.get() <= 0,
    (closed) => {
      if (!closed) return;
      hideWhenClosed.set(false);
      motion.shown.set(0);
    },
  );

  useEffect(() => {
    const first = !settledOnce.current;

    settledOnce.current = true;
    if (first && !shown) return;

    const value = motion.shown;
    const timing = (to: number, duration: number) => {
      "worklet";
      return withTiming(to, { duration: reduceMotion ? 0 : duration, easing: PRESENCE_EASE });
    };

    scheduleOnUI(() => {
      "worklet";
      const opened = progress.get();
      const rise = keyboardBarRise(motion);

      hideWhenClosed.set(false);
      if (shown && rise < 1 && opened < 1) {
        revealFrom.set(Math.max(0, (opened - rise) / (1 - rise)));
        return;
      }

      const state = keyboardState.get();
      const leaving = state === KeyboardState.CLOSING || state === KeyboardState.CLOSED;

      revealFrom.set(-1);
      value.set(rise);
      if (shown) {
        value.set(timing(1, PRESENCE_FAST_MS));
        return;
      }
      if (leaving) {
        hideWhenClosed.set(rise > 0);
        return;
      }
      value.set(timing(0, PRESENCE_SLOW_MS));
    });
  }, [hideWhenClosed, keyboardState, motion, progress, reduceMotion, revealFrom, shown]);

  useEffect(
    () => () => {
      motion.shown.set(0);
      revealFrom.set(-1);
    },
    [motion.shown, revealFrom],
  );
};

export interface KeyboardBarAccessoryProps {
  readonly motion: KeyboardBarMotion;
  readonly shown: boolean;
  readonly children: ReactNode;
}

export const KeyboardBarAccessory = ({ motion, shown, children }: KeyboardBarAccessoryProps) => {
  const reduceMotion = useReducedMotion();
  const { space, bottomInset, keyboardHeight, docked } = motion;
  const rise = useDerivedValue(() => keyboardBarRise(motion));
  const reveal = useDerivedValue(() => Math.max(rise.get(), docked.get()));
  const { interactive } = useRevealStage(reveal);
  const style = useAnimatedStyle(() => {
    const amount = keyboardBarRise(motion);
    const riding = Math.max(
      KEYBOARD_GAP * (1 - amount),
      bottomInset - keyboardHeight.get() - (space + KEYBOARD_GAP) * amount,
    );

    return { transform: [{ translateY: Math.min(riding, bottomInset * (1 - docked.get())) }] };
  });

  useHardwareKeyboardDock({ motion, shown, reduceMotion });
  useToolbarReveal({ motion, shown, reduceMotion });

  return (
    <View pointerEvents="box-none" style={{ height: space }}>
      <Animated.View
        pointerEvents={interactive ? "box-none" : "none"}
        accessibilityElementsHidden={!interactive}
        importantForAccessibility={interactive ? "auto" : "no-hide-descendants"}
        style={[ACCESSORY_FRAME, style]}
      >
        {children}
      </Animated.View>
    </View>
  );
};
