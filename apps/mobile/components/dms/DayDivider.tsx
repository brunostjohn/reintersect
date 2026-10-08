import { Text } from "@reintersect/ui-react-native";
import { View } from "react-native";
import { inboxDayLabel } from "@/components/notifications/inboxTime";

export interface DayDividerProps {
  timestamp: number;
}

export const DayDivider = ({ timestamp }: DayDividerProps) => (
  <View testID="dmDayDivider" className="flex-row items-center gap-3 px-4 pt-5 pb-1">
    <View className="h-px flex-1 bg-border" />
    <Text accessibilityRole="header" className="font-medium text-footnote text-muted-foreground">
      {inboxDayLabel(timestamp, Date.now())}
    </Text>
    <View className="h-px flex-1 bg-border" />
  </View>
);
