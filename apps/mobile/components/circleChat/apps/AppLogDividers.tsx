import type { ReactNode } from "react";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { ArrowUp } from "lucide-react-native";
import { View } from "react-native";
import { formatChatDay } from "@/components/chat/model/chatGrouping";
import { DIVIDER_HEIGHT_PX } from "@/components/chat/model/divider";
import { Icon } from "@/components/native/Icon";

const DIVIDER_FRAME = { height: DIVIDER_HEIGHT_PX };

interface LogDividerProps {
  ruleClassName?: string;
  accessibilityLabel?: string;
  testID: string;
  children: ReactNode;
}

const LogDivider = ({ ruleClassName, accessibilityLabel, testID, children }: LogDividerProps) => (
  <View
    accessible={accessibilityLabel !== undefined}
    accessibilityLabel={accessibilityLabel}
    className="flex-row items-center px-4 pt-4 pb-1"
    style={DIVIDER_FRAME}
    testID={testID}
  >
    <View className="h-5 min-w-0 flex-1 flex-row items-center gap-1.5">
      {children}
      <View className={cn("ml-1 h-px min-w-6 flex-1 bg-border/70", ruleClassName)} />
    </View>
  </View>
);

export interface AppLogDaySeparatorProps {
  at: number;
  now: number;
}

export const AppLogDaySeparator = ({ at, now }: AppLogDaySeparatorProps) => (
  <LogDivider testID="appLogDay">
    <Text className="shrink-0 font-medium font-sans text-muted-foreground text-xs leading-4">
      {formatChatDay({ at, now })}
    </Text>
  </LogDivider>
);

export const AppLogNewAbove = () => (
  <LogDivider
    ruleClassName="bg-foreground/25"
    accessibilityLabel={m.circles_apps_log_new_above()}
    testID="appLogNewAbove"
  >
    <View className="shrink-0 flex-row items-center gap-1">
      <Icon icon={ArrowUp} size={12} tone="label" strokeWidth={2.25} />
      <Text className="font-medium font-sans text-foreground text-xs leading-4">
        {m.common_labels_new_badge()}
      </Text>
    </View>
  </LogDivider>
);
