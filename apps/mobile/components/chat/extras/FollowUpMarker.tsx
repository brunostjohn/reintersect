import type { ChatFollowUp } from "@/components/chat/model/followUps";
import { Text } from "@reintersect/ui-react-native";
import { AlarmClock } from "lucide-react-native";
import { View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { followUpMarkerLabel } from "./followUpTime";

export interface FollowUpMarkerProps {
  readonly followUp: ChatFollowUp;
  readonly now: number;
}

export const FollowUpMarker = ({ followUp, now }: FollowUpMarkerProps) => (
  <View className="h-6 min-w-0 shrink flex-row items-center gap-1" testID="chatFollowUp">
    <Icon icon={AlarmClock} size={12} tone="secondary" />
    <Text numberOfLines={1} className="min-w-0 shrink text-muted-foreground text-xs leading-4">
      {followUpMarkerLabel(followUp, now)}
    </Text>
  </View>
);
