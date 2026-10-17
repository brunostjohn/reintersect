import type { IntegrationBlockInactiveReason } from "@reintersect/tiptap/isomorphic/blockUiView";
import { inactiveNoteText } from "@reintersect/tiptap/isomorphic/blockUiView";
import { Text } from "@reintersect/ui-react-native";
import { Unplug } from "lucide-react-native";
import { View } from "react-native";
import { Icon } from "@/components/native/Icon";

export interface BlockInactiveLineProps {
  readonly reason: IntegrationBlockInactiveReason;
  readonly app: string | undefined;
}

export const BlockInactiveLine = ({ reason, app }: BlockInactiveLineProps) => (
  <View testID="integrationBlockInactive" className="min-w-0 flex-row items-center gap-1.5">
    <View className="w-4 shrink-0 items-center">
      <Icon icon={Unplug} size={14} tone="secondary" />
    </View>
    <Text className="min-w-0 shrink text-[12.5px] text-muted-foreground leading-5">
      {inactiveNoteText({ reason, app })}
    </Text>
  </View>
);
