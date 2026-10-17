import type { AvatarUser } from "@/components/AvatarWrapper";
import type { NativeDropdownItem } from "@/components/menus/NativeDropdown";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { View } from "react-native";
import { AvatarWrapper } from "@/components/AvatarWrapper";
import { ActionMenuRow } from "@/components/settings/agents/ActionMenuRow";
import { SettingsItem } from "@/components/settings/SettingsItem";

const AVATAR_SIZE = 36;

export const memberRoleLabel = (role: string | null | undefined) => {
  if (role === "owner") return m.common_labels_owner();
  if (role === "admin") return m.common_labels_admin();
  return m.common_labels_member();
};

export interface MemberRowProps {
  testID: string;
  memberId: string;
  user: AvatarUser | null;
  name: string;
  email: string | null | undefined;
  role: string | null;
  isMe: boolean;
  menuItems: NativeDropdownItem[];
  separator: boolean;
}

export const MemberRow = ({
  testID,
  memberId,
  user,
  name,
  email,
  role,
  isMe,
  menuItems,
  separator,
}: MemberRowProps) => {
  const title = isMe ? `${name}${m.mobile_member_you_suffix()}` : name;
  const roleLabel = (
    <Text className="text-[13px] text-muted-foreground">{memberRoleLabel(role)}</Text>
  );
  const avatar = <AvatarWrapper memberId={memberId} user={user} className="size-9" />;

  if (menuItems.length === 0) {
    return (
      <SettingsItem
        testID={testID}
        title={title}
        subtitle={email ?? undefined}
        leading={avatar}
        leadingWidth={AVATAR_SIZE}
        trailing={
          <>
            {roleLabel}
            <View className="-mr-2 size-11" />
          </>
        }
        separator={separator}
        size="regular"
      />
    );
  }

  return (
    <ActionMenuRow
      testID={testID}
      title={title}
      subtitle={email ?? undefined}
      leading={avatar}
      leadingWidth={AVATAR_SIZE}
      trailing={roleLabel}
      items={menuItems}
      menuLabel={m.settings_workspace_members_open_menu()}
      menuTitle={email ? `${name}\n${email}` : name}
      separator={separator}
    />
  );
};
