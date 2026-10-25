import type { RecapStatus } from "@/components/calls/recap/useRecapCall";
import { m } from "@reintersect/copy/messages";
import { Button, Skeleton, Text } from "@reintersect/ui-react-native";
import { useEffect } from "react";
import { View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";

const PULSE_MS = 1000;
const PULSE_LOW = 0.45;
const LINE_WIDTHS = ["92%", "100%", "80%", "67%"] as const;

const WAITING_MESSAGES: Record<"transcribing" | "summarizing", () => string> = {
  transcribing: () => m.calls_recap_status_transcribing({ noun: "call" }),
  summarizing: m.calls_recap_writing_summary,
};

const SETTLED_MESSAGES: Record<"open" | "skipped", () => string> = {
  open: () => m.calls_recap_status_open({ noun: "call" }),
  skipped: () => m.calls_recap_status_skipped({ noun: "call" }),
};

const PulsingLabel = ({ label }: { label: string }) => {
  const reduceMotion = useReducedMotion();
  const opacity = useSharedValue(1);

  useEffect(() => {
    if (reduceMotion) return;

    const easing = Easing.inOut(Easing.quad);

    opacity.set(
      withRepeat(
        withSequence(
          withTiming(PULSE_LOW, { duration: PULSE_MS, easing }),
          withTiming(1, { duration: PULSE_MS, easing }),
        ),
        -1,
      ),
    );
  }, [opacity, reduceMotion]);

  const style = useAnimatedStyle(() => ({ opacity: opacity.get() }));

  return (
    <Animated.View style={style}>
      <Text className="font-medium text-[15px] text-muted-foreground leading-5">{label}</Text>
    </Animated.View>
  );
};

const Waiting = ({ status }: { status: "transcribing" | "summarizing" }) => (
  <View accessibilityLiveRegion="polite" className="gap-5">
    <PulsingLabel label={WAITING_MESSAGES[status]()} />
    <View
      className="gap-3"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Skeleton className="h-6 w-3/5 rounded-md" />
      {LINE_WIDTHS.map((width) => (
        <Skeleton key={width} className="h-3.5 rounded-md" style={{ width }} />
      ))}
    </View>
  </View>
);

export interface RecapProgressProps {
  deletedLabel: string;
  status: Exclude<RecapStatus, "ready">;
  retrying: boolean;
  onRetry?: () => void;
}

export const RecapProgress = ({ deletedLabel, status, retrying, onRetry }: RecapProgressProps) => {
  if (status === "transcribing" || status === "summarizing") return <Waiting status={status} />;

  if (status === "failed") {
    return (
      <View accessibilityRole="alert" className="items-start gap-3">
        <Text className="text-[15px] text-foreground leading-[21px]">
          {m.calls_recap_status_failed({ noun: "call" })}
        </Text>
        {onRetry ? (
          <Button variant="brand" size="sm" disabled={retrying} onPress={onRetry}>
            <Text>
              {retrying ? m.calls_recap_status_trying_again() : m.common_actions_try_again()}
            </Text>
          </Button>
        ) : null}
      </View>
    );
  }

  return (
    <Text className="text-[15px] text-muted-foreground leading-[21px]">
      {status === "deleted" ? deletedLabel : SETTLED_MESSAGES[status]()}
    </Text>
  );
};
