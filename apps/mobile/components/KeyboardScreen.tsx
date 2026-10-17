import type { NativeStackNavigationProp } from "expo-router";
import type { ParamListBase } from "expo-router/react-navigation";
import type { ReactNode } from "react";
import type { KeyboardBarMotion } from "./keyboardBarMotion";
import { useNavigation } from "expo-router";
import { useEffect } from "react";
import { KeyboardAvoidingView, Platform, View } from "react-native";
import { FORMATTING_BAR_SPACE } from "@/components/editor/EnrichedEditor";
import {
  releaseKeyboardArrival,
  ScreenKeyboardMotionProvider,
  useKeyboardBarMotion,
} from "./keyboardBarMotion";

const ARRIVAL_GRACE_MS = 400;
const ARRIVAL_TIMEOUT_MS = 4000;

export interface KeyboardScreenProps {
  children: ReactNode;
  keyboardVerticalOffset?: number;
}

export const KeyboardScreen = ({ children, keyboardVerticalOffset }: KeyboardScreenProps) => (
  <KeyboardAvoidingView
    behavior={Platform.OS === "ios" ? "padding" : undefined}
    keyboardVerticalOffset={keyboardVerticalOffset}
    className="flex-1"
  >
    {children}
  </KeyboardAvoidingView>
);

interface KeyboardArrivalReleaseProps {
  readonly motion: KeyboardBarMotion;
}

const KeyboardArrivalRelease = ({ motion }: KeyboardArrivalReleaseProps) => {
  const navigation = useNavigation<NativeStackNavigationProp<ParamListBase>>();

  useEffect(() => {
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const release = () => releaseKeyboardArrival(motion);
    const stops = [
      navigation.addListener("transitionEnd", ({ data }) => {
        if (!data.closing) timers.add(setTimeout(release, ARRIVAL_GRACE_MS));
      }),
      navigation.addListener("blur", release),
    ];

    timers.add(setTimeout(release, ARRIVAL_TIMEOUT_MS));

    return () => {
      for (const stop of stops) stop();
      for (const timer of timers) clearTimeout(timer);
    };
  }, [motion, navigation]);

  return null;
};

export interface ChatKeyboardScreenProps {
  readonly children: ReactNode;
  readonly arriving?: boolean;
}

export const ChatKeyboardScreen = ({ children, arriving = false }: ChatKeyboardScreenProps) => {
  const motion = useKeyboardBarMotion({ space: FORMATTING_BAR_SPACE, arriving });

  return (
    <ScreenKeyboardMotionProvider value={motion}>
      {arriving ? <KeyboardArrivalRelease motion={motion} /> : null}
      <View className="flex-1">{children}</View>
    </ScreenKeyboardMotionProvider>
  );
};
