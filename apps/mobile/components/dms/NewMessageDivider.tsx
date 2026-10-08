import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { View } from "react-native";

export const NewMessageDivider = () => (
  <View
    testID="dmNewMessageDivider"
    accessible
    accessibilityLabel={m.common_labels_new_badge()}
    className="flex-row items-center gap-2 px-4 pt-3 pb-1"
  >
    <Text className="font-medium text-caption2 text-destructive">
      {m.common_labels_new_badge()}
    </Text>
    <View className="h-px flex-1 bg-destructive" />
  </View>
);
