import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Lock } from "lucide-react-native";
import { View } from "react-native";
import { Icon } from "@/components/native/Icon";

export const InternalReplyMarker = () => (
  <View
    testID="internalReplyMarker"
    className="h-4 shrink-0 flex-row items-center gap-1 rounded-full border border-border px-1.5"
  >
    <Icon icon={Lock} size={11} tone="secondary" />
    <Text className="font-medium text-[11px] text-muted-foreground leading-[13px]">
      {m.connect_composer_internal_badge()}
    </Text>
  </View>
);
