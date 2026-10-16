import { Text } from "@reintersect/ui-react-native";
import { Ban, CircleCheck, Clock3 } from "lucide-react-native";
import { View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { remainingLabel } from "@/lib/agents/connectorDecisions";

export type ConnectorResolution = "approved" | "denied" | "expired" | "sent" | "skipped";

const RESOLUTION_ICONS = {
  approved: CircleCheck,
  sent: CircleCheck,
  denied: Ban,
  skipped: Ban,
  expired: Clock3,
} as const;

interface ConnectorDeadlineProps {
  remainingMs: number;
  note?: string;
}

export const ConnectorDeadline = ({ remainingMs, note }: ConnectorDeadlineProps) => (
  <View className="min-w-0 shrink gap-0.5">
    <View className="flex-row items-center gap-1.5">
      <Icon icon={Clock3} size={13} tone="secondary" />
      <Text className="text-footnote text-muted-foreground tabular-nums">
        {remainingLabel(remainingMs)}
      </Text>
    </View>
    {note === undefined ? null : (
      <Text className="text-footnote text-muted-foreground">{note}</Text>
    )}
  </View>
);

interface ConnectorResolvedLineProps {
  status: ConnectorResolution;
  label: string;
}

export const ConnectorResolvedLine = ({ status, label }: ConnectorResolvedLineProps) => (
  <View
    accessibilityRole="text"
    accessibilityLiveRegion="polite"
    className="flex-row items-center gap-1.5"
  >
    <Icon icon={RESOLUTION_ICONS[status]} size={13} tone="secondary" />
    <Text className="text-footnote text-muted-foreground">{label}</Text>
  </View>
);
