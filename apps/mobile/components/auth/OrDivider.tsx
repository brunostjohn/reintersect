import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { View } from "react-native";

export const OrDivider = () => (
  <View
    accessibilityElementsHidden
    importantForAccessibility="no-hide-descendants"
    className="flex-row items-center gap-3"
  >
    <View className="h-px flex-1 bg-border" />
    <Text className="text-muted-foreground text-xs">{m.auth_login_divider()}</Text>
    <View className="h-px flex-1 bg-border" />
  </View>
);
