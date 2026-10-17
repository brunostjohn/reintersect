import type { NativeMenuItem } from "@/components/native/types";
import type { WorkspaceInviteRowData } from "./types";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Ellipsis, Mail } from "lucide-react-native";
import { memo } from "react";
import { Pressable, View } from "react-native";
import { RowUpgradeScope } from "@/components/lists/rowUpgrades";
import { NativeDropdown } from "@/components/menus/NativeDropdown";
import { Icon } from "@/components/native/Icon";
import { NativeContextMenu } from "@/components/native/NativeContextMenu";
import { inviteMetaLine } from "./memberLabels";

const claimMenuTouch = () => undefined;

export interface InviteListRowProps {
  invitation: WorkspaceInviteRowData;
  now: number;
  onResend: (invitation: WorkspaceInviteRowData) => void;
  onCancel: (invitation: WorkspaceInviteRowData) => void;
}

const InviteListRowView = ({ invitation, now, onResend, onCancel }: InviteListRowProps) => {
  const menuItems: NativeMenuItem[] = [
    {
      icon: "send",
      label: m.settings_workspace_invite_resend(),
      onPress: () => onResend(invitation),
    },
    {
      inline: true,
      label: "",
      submenu: [
        {
          destructive: true,
          icon: "trash",
          label: m.settings_workspace_invite_cancel(),
          onPress: () => onCancel(invitation),
        },
      ],
    },
  ];

  return (
    <RowUpgradeScope>
      <NativeContextMenu items={menuItems} title={invitation.email}>
        <View
          testID={`settingsInviteRow-${invitation.id}`}
          className="flex-row items-center gap-3 py-3 pr-2 pl-4"
        >
          <View className="size-8 items-center justify-center rounded-md border border-border">
            <Icon icon={Mail} size={16} tone="secondary" />
          </View>
          <View className="min-w-0 flex-1 gap-0.5">
            <Text numberOfLines={1} className="font-medium text-sm">
              {invitation.email}
            </Text>
            <Text numberOfLines={1} className="text-[13px] text-muted-foreground leading-[18px]">
              {inviteMetaLine(invitation, now)}
            </Text>
          </View>
          <NativeDropdown items={menuItems} label={invitation.email}>
            <Pressable
              testID={`settingsInviteRowMenu-${invitation.id}`}
              accessibilityRole="button"
              accessibilityLabel={m.common_a11y_actions_for({ name: invitation.email })}
              onPress={claimMenuTouch}
              className="size-11 items-center justify-center"
            >
              <Icon icon={Ellipsis} size={16} tone="secondary" />
            </Pressable>
          </NativeDropdown>
        </View>
      </NativeContextMenu>
    </RowUpgradeScope>
  );
};

export const InviteListRow = memo(InviteListRowView);
