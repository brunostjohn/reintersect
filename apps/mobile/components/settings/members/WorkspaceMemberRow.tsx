import type { NativeMenuItem } from "@/components/native/types";
import type { WorkspaceMemberRowData } from "./types";
import { m } from "@reintersect/copy/messages";
import { EmojiText, Text } from "@reintersect/ui-react-native";
import { useRouter } from "expo-router";
import { memo } from "react";
import { Pressable, View } from "react-native";
import { AvatarWrapper } from "@/components/AvatarWrapper";
import { RowUpgradeScope } from "@/components/lists/rowUpgrades";
import { NativeDropdown } from "@/components/menus/NativeDropdown";
import { NativeContextMenu } from "@/components/native/NativeContextMenu";
import { CopyFeedbackIcon } from "@/components/publicLinks/CopyFeedbackIcon";
import { ELLIPSIS_GLYPH } from "@/components/publicLinks/morphGlyphs";
import { useCopyFeedback } from "@/components/publicLinks/useCopyFeedback";
import { usePresence } from "@/lib/presence/context";
import { isMemberLocked, memberFirstName, memberMetaLine, memberName } from "./memberLabels";
import { QualifierChip } from "./QualifierChip";
import { copyMemberEmail } from "./useMemberActions";

const AVATAR_SIZE = 32;
const STATUS_SHRINK = { flexShrink: 999 };

const claimMenuTouch = () => undefined;

const MemberStatusInline = ({ memberId }: { memberId: string }) => {
  const { status } = usePresence(memberId);

  if (status === null) return null;

  return (
    <View
      accessible
      accessibilityLabel={m.member_status_sr_label({ status: status.text ?? status.emoji })}
      className="min-w-0 flex-row items-center gap-1"
      style={STATUS_SHRINK}
    >
      <EmojiText size={13}>{status.emoji}</EmojiText>
      {status.text ? (
        <Text numberOfLines={1} className="min-w-0 shrink text-[13px] text-muted-foreground">
          {status.text}
        </Text>
      ) : null}
    </View>
  );
};

export interface WorkspaceMemberRowProps {
  member: WorkspaceMemberRowData;
  isMe: boolean;
  onOpen: (member: WorkspaceMemberRowData, isMe: boolean) => void;
  onRemove: (member: WorkspaceMemberRowData) => void;
}

const WorkspaceMemberRowView = ({ member, isMe, onOpen, onRemove }: WorkspaceMemberRowProps) => {
  const router = useRouter();
  const email = member.user?.email ?? "";
  const feedback = useCopyFeedback(email);
  const name = memberName(member);
  const removable = !isMemberLocked({ role: member.role, isMe });

  const removal: NativeMenuItem[] = removable
    ? [
        {
          inline: true,
          label: "",
          submenu: [
            {
              destructive: true,
              icon: "user-minus",
              label: m.settings_workspace_members_remove_from_workspace(),
              onPress: () => onRemove(member),
            },
          ],
        },
      ]
    : [];
  const menuItems: NativeMenuItem[] = [
    {
      inline: true,
      label: "",
      submenu: [
        isMe
          ? {
              icon: "user-pen",
              label: m.settings_workspace_member_row_edit_profile(),
              onPress: () => router.push("/settings/profile"),
            }
          : {
              icon: "message-square",
              label: m.settings_workspace_member_row_message({ name: memberFirstName(member) }),
              onPress: () => router.push(`/person/${member.id}`),
            },
        {
          icon: "copy",
          label: m.settings_workspace_member_row_copy_email(),
          disabled: email.length === 0,
          onPress: () => feedback.copy(() => copyMemberEmail(email)),
        },
      ],
    },
    ...removal,
  ];

  return (
    <RowUpgradeScope>
      <NativeContextMenu items={menuItems} title={name}>
        <Pressable
          testID={`settingsMemberRow-${member.id}`}
          onPress={() => onOpen(member, isMe)}
          accessibilityRole="button"
          accessibilityLabel={m.settings_workspace_members_view_details({ name })}
          className="flex-row items-center gap-3 py-3 pr-2 pl-4 active:bg-muted"
        >
          <AvatarWrapper memberId={member.id} user={member.user} presence size={AVATAR_SIZE} />
          <View className="min-w-0 flex-1 gap-0.5">
            <View className="min-w-0 flex-row items-center gap-1.5">
              <Text numberOfLines={1} className="shrink font-medium text-sm">
                {name}
              </Text>
              {isMe ? <QualifierChip label={m.common_labels_you()} /> : null}
              <MemberStatusInline memberId={member.id} />
            </View>
            <Text numberOfLines={1} className="text-[13px] text-muted-foreground leading-[18px]">
              {memberMetaLine(member)}
            </Text>
          </View>
          <NativeDropdown items={menuItems} label={name}>
            <Pressable
              testID={`settingsMemberRowMenu-${member.id}`}
              accessibilityRole="button"
              accessibilityLabel={m.common_a11y_actions_for({ name })}
              onPress={claimMenuTouch}
              className="size-11 items-center justify-center"
            >
              <CopyFeedbackIcon copied={feedback.copied} idle={ELLIPSIS_GLYPH} tone="secondary" />
            </Pressable>
          </NativeDropdown>
        </Pressable>
      </NativeContextMenu>
    </RowUpgradeScope>
  );
};

export const WorkspaceMemberRow = memo(WorkspaceMemberRowView);
