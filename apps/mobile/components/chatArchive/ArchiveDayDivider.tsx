import { Text } from "@reintersect/ui-react-native";
import { View } from "react-native";
import { ArchivePulse } from "./ArchivePulse";
import { formatArchiveDay } from "./archiveGrouping";

export interface ArchiveDayDividerProps {
  createdAt: number;
  highlighted: boolean;
}

export const ArchiveDayDivider = ({ createdAt, highlighted }: ArchiveDayDividerProps) => (
  <View className="flex-row items-center gap-2 px-4 pt-5 pb-1">
    <View className="h-px flex-1 bg-border" />
    <View className="rounded-full px-2.5 py-1">
      <Text accessibilityRole="header" className="font-medium text-footnote text-muted-foreground">
        {formatArchiveDay(createdAt, Date.now())}
      </Text>
      <ArchivePulse active={highlighted} radius={999} />
    </View>
    <View className="h-px flex-1 bg-border" />
  </View>
);
