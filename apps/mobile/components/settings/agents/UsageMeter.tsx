import type { AccountMeter, MeterTone } from "@/components/settings/agents/providerAccounts";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { View } from "react-native";
import { formatResetIn } from "@/components/settings/agents/providerAccounts";
import { useStatusColor } from "@/hooks/useStatusColor";
import { useTheme } from "@/hooks/useTheme";

const FIGURE_TONE: Record<MeterTone, string> = {
  critical: "text-destructive",
  normal: "text-foreground",
  warning: "text-[#d97706] dark:text-[#fbbf24]",
};

export const UsageMeter = ({ meter, now }: { meter: AccountMeter; now: number }) => {
  const theme = useTheme();
  const warning = useStatusColor("warning");
  const fill: Record<MeterTone, string> = {
    critical: theme.destructive,
    normal: theme.mutedForeground,
    warning,
  };
  const resets =
    meter.resetsAt === null
      ? null
      : m.settings_agents_usage_resets({ resetsIn: formatResetIn(meter.resetsAt, now) });
  const percent = m.settings_agents_usage_percent({ percent: meter.percent });

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={meter.label}
      accessibilityValue={{ min: 0, max: 100, now: meter.percent, text: percent }}
      accessibilityHint={resets ?? undefined}
      className="gap-1.5"
    >
      <View className="flex-row items-baseline gap-3">
        <Text className="min-w-0 flex-1 text-muted-foreground text-xs leading-4" numberOfLines={1}>
          <Text className="font-medium text-muted-foreground text-xs">{meter.label}</Text>
          {resets === null ? null : ` · ${resets}`}
        </Text>
        <Text className={cn("font-medium text-xs leading-4 tabular-nums", FIGURE_TONE[meter.tone])}>
          {percent}
        </Text>
      </View>
      <View className="h-1 overflow-hidden rounded-full bg-muted">
        <View
          className="h-full rounded-full"
          style={{ backgroundColor: fill[meter.tone], width: `${meter.percent}%` }}
        />
      </View>
    </View>
  );
};
