import { Text } from "@reintersect/ui-react-native";
import { View } from "react-native";

const MAX_DISPLAY = 99;

export interface UnreadBadgeProps {
  count: number;
}

export const UnreadBadge = ({ count }: UnreadBadgeProps) => (
  <View className="h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5">
    <Text className="font-semibold text-caption1 text-primary-foreground tabular-nums">
      {count > MAX_DISPLAY ? `${MAX_DISPLAY}+` : count}
    </Text>
  </View>
);
