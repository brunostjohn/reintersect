import type { MutatorResult } from "@reintersect/database/zero";
import type { ProactiveReadState } from "@/components/settings/agents/types";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { cn, Skeleton, Text } from "@reintersect/ui-react-native";
import { mutators } from "@reintersect/zero";
import { useEffect, useState } from "react";
import { StyleSheet, Switch, View } from "react-native";
import Animated, { useReducedMotion } from "react-native-reanimated";
import { presenceFadeOut } from "@/components/native/presenceMotion";
import { useTheme } from "@/hooks/useTheme";
import { runMutation } from "@/lib/runMutation";

const PENDING_TOGGLE_MS = 8000;

const FAILED_OPACITY = 0.4;

interface PendingToggle {
  from: boolean;
  next: boolean;
}

const onFailure = (phase: MutatorResult["client"], fail: () => void) => {
  void phase.then((settled) => {
    if (settled.type === "error") fail();
  }, fail);
};

export interface ProactiveReadSwitchProps {
  read: ProactiveReadState;
  inset: number;
}

export const ProactiveReadSwitch = ({ read, inset }: ProactiveReadSwitchProps) => {
  const z = useZero();
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  const [toggle, setToggle] = useState<PendingToggle | null>(null);
  const value = read.enabled ?? false;
  const shown = toggle !== null && toggle.from === value ? toggle.next : value;
  const loading = read.enabled === undefined && !read.failed;
  const settledOpacity = read.failed ? FAILED_OPACITY : 1;
  const hint = read.failed
    ? m.settings_agents_proactive_read_load_failed()
    : m.settings_agents_proactive_read_hint();

  useEffect(() => {
    if (toggle === null) return undefined;
    const timer = setTimeout(() => setToggle(null), PENDING_TOGGLE_MS);
    return () => clearTimeout(timer);
  }, [toggle]);

  useEffect(() => {
    setToggle((pending) => (pending === null || pending.from === value ? pending : null));
  }, [value]);

  const change = (enabled: boolean) => {
    const result = z.mutate(
      mutators.proactiveRead.set({ source: read.target.source, key: read.target.key, enabled }),
    );
    const clear = () => setToggle(null);

    setToggle({ from: value, next: enabled });
    runMutation(result, { title: m.settings_agents_proactive_read_failed() });
    onFailure(result.client, clear);
    onFailure(result.server, clear);
  };

  return (
    <View
      testID="proactiveReadSwitch"
      className="flex-row items-center gap-3 pr-4 pb-3.5"
      style={{ paddingLeft: inset }}
    >
      <View className="min-w-0 flex-1">
        <Text className="font-medium text-[13px] leading-[18px]">
          {m.settings_agents_proactive_read_label()}
        </Text>
        <Text
          className={cn(
            "mt-px text-xs leading-4",
            read.failed ? "text-destructive" : "text-muted-foreground",
          )}
        >
          {hint}
        </Text>
      </View>
      <View>
        <Switch
          value={shown}
          disabled={loading || read.failed}
          accessibilityLabel={m.settings_agents_proactive_read_label()}
          accessibilityHint={hint}
          style={{ alignSelf: "center", opacity: loading ? 0 : settledOpacity }}
          trackColor={{ true: theme.brand }}
          thumbColor={shown ? theme.brandForeground : undefined}
          onValueChange={change}
        />
        {loading ? (
          <Animated.View exiting={presenceFadeOut(reduceMotion)} style={StyleSheet.absoluteFill}>
            <Skeleton testID="proactiveReadSwitchSkeleton" className="flex-1 rounded-full" />
          </Animated.View>
        ) : null}
      </View>
    </View>
  );
};
