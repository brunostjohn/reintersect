import type { NativeStackNavigationProp } from "expo-router";
import type { ParamListBase } from "expo-router/react-navigation";
import type { RefObject } from "react";
import type { TextInput } from "react-native";
import type { EnrichedTextInputInstance } from "react-native-enriched-html";
import { useNavigation } from "expo-router";
import { useEffect, useState } from "react";
import { activeEnrichedEditor } from "@/lib/activeEditor";

export type ComposerOpenFocusTarget = "body" | "title";

interface UseComposerOpenFocusOptions {
  readonly initialTitle: string;
  readonly titleRef: RefObject<TextInput | null>;
  readonly bodyRef: RefObject<EnrichedTextInputInstance | null>;
}

export const useComposerOpenFocus = ({
  initialTitle,
  titleRef,
  bodyRef,
}: UseComposerOpenFocusOptions) => {
  const navigation = useNavigation<NativeStackNavigationProp<ParamListBase>>();
  const [target] = useState<ComposerOpenFocusTarget>(() =>
    initialTitle.trim().length > 0 ? "body" : "title",
  );

  useEffect(() => {
    const focusTargetIfIdle = () => {
      if (titleRef.current?.isFocused() || activeEnrichedEditor.current !== null) return;
      if (target === "title") titleRef.current?.focus();
      else bodyRef.current?.focus();
    };

    if (target === "body") bodyRef.current?.focus();

    const stopTransitionEnd = navigation.addListener("transitionEnd", ({ data }) => {
      if (data.closing) return;
      stop();
      focusTargetIfIdle();
    });
    const stopBlur = navigation.addListener("blur", () => stop());
    const stop = () => {
      stopTransitionEnd();
      stopBlur();
    };

    return stop;
  }, [bodyRef, navigation, target, titleRef]);

  return target;
};
