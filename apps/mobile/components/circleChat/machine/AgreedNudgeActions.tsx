import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { useEffect } from "react";
import { Pressable, View } from "react-native";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated";
import { RunningPulse } from "@/components/agents/panel/RunningPulse";
import { haptics } from "@/lib/haptics";
import {
  MACHINE_EASE,
  NUDGE_SETTLE_SCALE,
  NUDGE_STATE_DELAY_MS,
  NUDGE_STATE_MS,
} from "./machineMotion";

const STATE_TIMING = { duration: NUDGE_STATE_MS, easing: MACHINE_EASE };

export interface AgreedNudgeActionsProps {
  writing: boolean;
  onNotYet: () => void;
  onConfirm: () => void;
}

export const AgreedNudgeActions = ({ writing, onNotYet, onConfirm }: AgreedNudgeActionsProps) => {
  const reduceMotion = useReducedMotion();
  const settled = useSharedValue(writing ? 1 : 0);
  const shown = useSharedValue(writing ? 1 : 0);

  useEffect(() => {
    settled.set(withTiming(writing ? 1 : 0, STATE_TIMING));
    shown.set(
      writing
        ? withDelay(NUDGE_STATE_DELAY_MS, withTiming(1, STATE_TIMING))
        : withTiming(0, STATE_TIMING),
    );
  }, [settled, shown, writing]);

  const actionsStyle = useAnimatedStyle(() => ({
    opacity: 1 - settled.get(),
    transform: [{ scale: reduceMotion ? 1 : 1 - (1 - NUDGE_SETTLE_SCALE) * settled.get() }],
  }));
  const writingStyle = useAnimatedStyle(() => ({ opacity: shown.get() }));

  return (
    <View className="ml-auto h-8 justify-center">
      <Animated.View
        pointerEvents={writing ? "none" : "auto"}
        accessibilityElementsHidden={writing}
        className="flex-row items-center justify-end gap-1"
        style={[{ transformOrigin: "right" }, actionsStyle]}
        testID="agreedNudgeActions"
      >
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            haptics.select();
            onNotYet();
          }}
          className="h-8 justify-center rounded-full px-3 active:bg-muted"
          testID="agreedNudgeNotYet"
        >
          <Text className="font-medium font-sans text-[13px] text-muted-foreground">
            {m.circle_chat_machine_agreed_not_yet()}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            haptics.tap();
            onConfirm();
          }}
          className="h-8 justify-center rounded-full bg-primary px-3 active:opacity-80"
          testID="agreedNudgeConfirm"
        >
          <Text className="font-medium font-sans text-[13px] text-primary-foreground">
            {m.circle_chat_machine_agreed_confirm()}
          </Text>
        </Pressable>
      </Animated.View>
      {writing ? (
        <Animated.View
          pointerEvents="none"
          className="absolute inset-0 flex-row items-center justify-end pr-3"
          style={writingStyle}
          testID="agreedNudgeWriting"
        >
          <RunningPulse active>
            <Text className="font-sans text-[13px] text-muted-foreground leading-5">
              {m.circle_chat_machine_agreed_writing()}
            </Text>
          </RunningPulse>
        </Animated.View>
      ) : null}
    </View>
  );
};
