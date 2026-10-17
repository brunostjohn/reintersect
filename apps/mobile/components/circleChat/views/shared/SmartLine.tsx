import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { useEffect } from "react";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";

const PULSE_MS = 1000;
const PULSE_LOW = 0.55;

const LINE_CLASS = "text-muted-foreground text-xs leading-4";

export interface SmartLineProps {
  text: string | null;
  pending: boolean;
  lines?: number;
  className?: string;
}

const PendingLine = ({ className }: Pick<SmartLineProps, "className">) => {
  const reduceMotion = useReducedMotion();
  const opacity = useSharedValue(1);
  const style = useAnimatedStyle(() => ({ opacity: opacity.get() }));

  useEffect(() => {
    if (reduceMotion) return;

    const ease = Easing.inOut(Easing.quad);

    opacity.set(
      withRepeat(
        withSequence(
          withTiming(PULSE_LOW, { duration: PULSE_MS, easing: ease }),
          withTiming(1, { duration: PULSE_MS, easing: ease }),
        ),
        -1,
      ),
    );

    return () => cancelAnimation(opacity);
  }, [opacity, reduceMotion]);

  return (
    <Animated.View style={style}>
      <Text numberOfLines={1} className={cn(LINE_CLASS, className)}>
        {m.circle_chat_smart_line_pending()}
      </Text>
    </Animated.View>
  );
};

export const SmartLine = ({ text, pending, lines = 2, className }: SmartLineProps) => {
  const line = text?.trim() ?? "";

  if (line.length === 0) return pending ? <PendingLine className={className} /> : null;

  return (
    <Text
      numberOfLines={lines}
      accessibilityHint={m.circle_chat_machine_written()}
      className={cn(LINE_CLASS, className)}
    >
      {line}
    </Text>
  );
};
