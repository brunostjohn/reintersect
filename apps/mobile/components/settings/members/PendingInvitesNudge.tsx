import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { ArrowRight, Mail } from "lucide-react-native";
import { Pressable } from "react-native";
import { Icon } from "@/components/native/Icon";

export interface PendingInvitesNudgeProps {
  count: number;
  onPress: () => void;
}

export const PendingInvitesNudge = ({ count, onPress }: PendingInvitesNudgeProps) => {
  const label = m.settings_workspace_members_pending_count({ count });

  return (
    <Pressable
      testID="settingsPendingInvitesNudge"
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      className="mx-4 mb-3 h-8 flex-row items-center gap-2 self-start rounded-md px-1 active:opacity-60"
    >
      <Icon icon={Mail} size={14} tone="secondary" />
      <Text className="text-[13px] text-muted-foreground tabular-nums">{label}</Text>
      <Icon icon={ArrowRight} size={14} tone="secondary" />
    </Pressable>
  );
};
