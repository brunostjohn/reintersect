import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";
import type { Circle } from "@/components/circles/circleContext";
import type { NativeDropdownItem } from "@/components/menus/NativeDropdown";
import { m } from "@reintersect/copy/messages";
import { Alert } from "react-native";
import { confirmDestructive } from "@/lib/confirm";
import { memberDisplayName } from "@/lib/people";

export type CircleMemberRow = QueryResultType<typeof queries.circles.members>[number];
export type TeamRole = CircleMemberRow["role"];

export interface ConfirmVisibilityChangeOptions {
  isOpen: boolean;
  makeClosed: () => void;
  makeOpen: () => void;
}

export const confirmVisibilityChange = ({
  isOpen,
  makeClosed,
  makeOpen,
}: ConfirmVisibilityChangeOptions) => {
  if (isOpen) {
    Alert.alert(
      m.mobile_settings_membermenu_make_this_circle_closed(),
      m.mobile_settings_membermenu_only_members_you_explicitly_add(),
      [
        { style: "cancel", text: m.common_actions_cancel() },
        { onPress: makeClosed, text: m.mobile_settings_membermenu_make_closed() },
      ],
    );
    return;
  }

  Alert.alert(
    m.mobile_settings_membermenu_make_this_circle_open(),
    m.mobile_settings_membermenu_everyone_in_your_workspace_will(),
    [
      { style: "cancel", text: m.common_actions_cancel() },
      { onPress: makeOpen, text: m.mobile_settings_membermenu_make_open() },
    ],
  );
};

export interface MemberMenuOptions {
  row: CircleMemberRow;
  visibility: Circle["visibility"];
  iAmOwner: boolean;
  changeRole: (memberId: string, role: TeamRole) => void;
  removeMember: (memberId: string) => void;
}

export const buildMemberMenuItems = ({
  row,
  visibility,
  iAmOwner,
  changeRole,
  removeMember,
}: MemberMenuOptions): NativeDropdownItem[] => {
  const name = memberDisplayName(row.member?.user);
  const roleItems: NativeDropdownItem[] =
    row.role === "admin"
      ? [
          {
            label: m.mobile_settings_members_make_member(),
            onPress: () => changeRole(row.memberId, "member"),
            icon: "user",
          },
        ]
      : [
          {
            label: m.mobile_settings_members_make_admin(),
            onPress: () => changeRole(row.memberId, "admin"),
            icon: "shield",
          },
        ];
  const transferItems: NativeDropdownItem[] = iAmOwner
    ? [
        {
          label: m.circles_members_transfer_action(),
          onPress: () =>
            confirmDestructive({
              confirmLabel: m.circles_members_transfer_action(),
              message: m.mobile_settings_membermenu_they_ll_become_the_owner(),
              onConfirm: () => changeRole(row.memberId, "owner"),
              title: m.mobile_circle_transfer_owner_title({ name }),
            }),
          icon: "crown",
        },
      ]
    : [];
  const removeItems: NativeDropdownItem[] =
    visibility === "private"
      ? [
          {
            destructive: true,
            label: m.mobile_settings_membermenu_remove_from_circle(),
            onPress: () =>
              confirmDestructive({
                confirmLabel: m.common_actions_remove(),
                message: m.mobile_settings_membermenu_they_ll_lose_access_until(),
                onConfirm: () => removeMember(row.memberId),
                title: m.mobile_circle_remove_member_title({ name }),
              }),
            icon: "user-minus",
          },
        ]
      : [];

  return [...roleItems, ...transferItems, ...removeItems];
};
