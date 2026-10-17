import { m } from "@reintersect/copy/messages";
import { CompactionSystemEventDataSchema } from "@reintersect/effect/schema";
import { Text } from "@reintersect/ui-react-native";
import { Option, Schema } from "effect";
import { FoldVertical } from "lucide-react-native";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { Icon } from "@/components/native/Icon";

interface AgentCompactionRowProps {
  data: unknown;
  createdAt: number;
  working: boolean;
}

const durationLabel = (durationMs: number) => {
  const seconds = Math.max(1, Math.floor(durationMs / 1000));
  if (seconds < 60) return m.common_time_seconds_compact({ seconds });
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return remainder === 0
    ? m.common_time_minutes_compact({ minutes })
    : m.common_time_minutes_seconds_compact({ minutes, seconds: remainder });
};

export const AgentCompactionRow = ({ data, createdAt, working }: AgentCompactionRowProps) => {
  const [clock, setClock] = useState(() => ({ createdAt, nowMs: Date.now() }));
  const state = Option.getOrNull(Schema.decodeUnknownOption(CompactionSystemEventDataSchema)(data));
  const pending = state?.status === "pending";

  if (clock.createdAt !== createdAt) {
    setClock({ createdAt, nowMs: Date.now() });
  }

  const now = clock.nowMs;

  useEffect(() => {
    if (!(pending && working)) return;
    const timer = setInterval(
      () => setClock((current) => ({ ...current, nowMs: Date.now() })),
      1000,
    );
    return () => clearInterval(timer);
  }, [pending, working]);

  if (!state || (pending && (!working || now - createdAt >= 1_200_000))) return null;
  const durationMs = state.status === "done" ? state.durationMs : Math.max(0, now - createdAt);
  const label =
    state.status === "done" ? m.agents_compaction_done() : m.agents_compaction_running();

  return (
    <View
      accessibilityRole="text"
      className="my-1 min-h-11 flex-row items-center justify-center gap-2 px-3"
    >
      <Icon icon={FoldVertical} size={14} tone="secondary" />
      <Text className="text-footnote text-muted-foreground">
        {durationMs < 1000
          ? label
          : m.common_labels_label_with_duration({ label, duration: durationLabel(durationMs) })}
      </Text>
    </View>
  );
};
