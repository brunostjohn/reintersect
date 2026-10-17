import type { ReactNode } from "react";
import type { NativeMenuItem } from "@/components/native/types";
import type { AssignableRole, WorkspaceMemberRowData } from "./types";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { ChevronDown } from "lucide-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { NativeDropdown } from "@/components/menus/NativeDropdown";
import { Icon } from "@/components/native/Icon";
import { CopyFeedbackIcon } from "@/components/publicLinks/CopyFeedbackIcon";
import { useCopyFeedback } from "@/components/publicLinks/useCopyFeedback";
import {
  memberName,
  memberRoleLabel,
  removalBlockedReason,
  roleBlockedReason,
} from "./memberLabels";
import { copyMemberEmail } from "./useMemberActions";

const ASSIGNABLE_ROLES = ["admin", "member"] as const satisfies ReadonlyArray<AssignableRole>;

const ROLE_DESCRIPTIONS = {
  admin: () => m.settings_workspace_members_role_admin_description(),
  member: () => m.settings_workspace_members_role_member_description(),
} satisfies Record<AssignableRole, () => string>;

export const SheetSection = ({ label, children }: { label: string; children: ReactNode }) => (
  <View className="gap-2.5">
    <Text
      accessibilityRole="header"
      className="font-semibold text-[11px] text-muted-foreground uppercase tracking-[0.88px]"
    >
      {label}
    </Text>
    {children}
  </View>
);

const BlockedReason = ({ children }: { children: string | undefined }) =>
  children === undefined ? null : (
    <Text className="text-muted-foreground text-xs leading-5">{children}</Text>
  );

export const MemberEmailField = ({ email }: { email: string }) => {
  const feedback = useCopyFeedback(email);

  return (
    <Pressable
      onPress={() => feedback.copy(() => copyMemberEmail(email))}
      accessibilityRole="button"
      accessibilityLabel={m.circles_members_email_copy_label({ email })}
      className="min-h-11 flex-row items-center gap-1.5 self-start active:opacity-60"
    >
      <Text className="shrink text-base text-foreground">{email}</Text>
      <CopyFeedbackIcon copied={feedback.copied} size={14} tone="secondary" />
    </Pressable>
  );
};

interface MemberRoleFieldProps {
  member: WorkspaceMemberRowData;
  isMe: boolean;
  onChange: (role: AssignableRole) => Promise<boolean>;
}

export const MemberRoleField = ({ member, isMe, onChange }: MemberRoleFieldProps) => {
  const [failed, setFailed] = useState(false);
  const blocked = roleBlockedReason({ role: member.role, isMe });
  const roleLabel = memberRoleLabel(member.role);

  const items = ASSIGNABLE_ROLES.map(
    (role): NativeMenuItem => ({
      label: memberRoleLabel(role),
      subtitle: ROLE_DESCRIPTIONS[role](),
      checked: member.role === role,
      onPress: () => {
        if (role === member.role) return;
        setFailed(false);
        void onChange(role).then((ok) => setFailed(!ok));
      },
    }),
  );

  const trigger = (
    <View
      accessibilityRole="button"
      accessibilityLabel={m.settings_workspace_member_row_role_for({ name: memberName(member) })}
      accessibilityValue={{ text: roleLabel }}
      accessibilityState={{ disabled: blocked !== undefined }}
      className={cn(
        "h-11 flex-row items-center justify-between rounded-lg bg-secondary px-3",
        blocked !== undefined && "opacity-50",
      )}
    >
      <Text className="font-medium text-base text-secondary-foreground">{roleLabel}</Text>
      <Icon icon={ChevronDown} size={16} tone="secondary" />
    </View>
  );

  return (
    <>
      {blocked === undefined ? (
        <NativeDropdown items={items} label={m.common_labels_role()}>
          {trigger}
        </NativeDropdown>
      ) : (
        trigger
      )}
      <BlockedReason>{blocked}</BlockedReason>
      {failed ? (
        <Text accessibilityRole="alert" className="text-[13px] text-destructive">
          {m.settings_workspace_members_role_update_failed()}
        </Text>
      ) : null}
    </>
  );
};

interface MemberRemoveButtonProps {
  member: WorkspaceMemberRowData;
  isMe: boolean;
  onPress: () => void;
}

export const MemberRemoveButton = ({ member, isMe, onPress }: MemberRemoveButtonProps) => {
  const blocked = removalBlockedReason({ role: member.role, isMe });

  return (
    <View className="gap-2">
      <Pressable
        testID="settingsMemberSheetRemove"
        onPress={onPress}
        disabled={blocked !== undefined}
        accessibilityRole="button"
        accessibilityState={{ disabled: blocked !== undefined }}
        className={cn(
          "min-h-11 items-center justify-center rounded-md border border-destructive/80 px-4 active:bg-destructive/10",
          blocked !== undefined && "opacity-40",
        )}
      >
        <Text className="font-medium text-destructive text-sm">
          {m.settings_workspace_members_remove_from_workspace()}
        </Text>
      </Pressable>
      <View className="px-1">
        <BlockedReason>{blocked}</BlockedReason>
      </View>
    </View>
  );
};
