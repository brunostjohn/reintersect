import type { PostNotificationPreference, TeamNotificationMode } from "@reintersect/zero/mutations";
import type { NativeMenuItem } from "@/components/native/types";
import { m } from "@reintersect/copy/messages";
import { Array } from "effect";

export interface ConversationNotifications {
  readonly preference: PostNotificationPreference;
  readonly circleMode: TeamNotificationMode | undefined;
}

export type CopyTextState = "hidden" | "enabled" | "disabled";

export interface ConversationRowMenuOptions {
  readonly copyText: CopyTextState;
  readonly canInvite: boolean;
  readonly sharePublicly: NativeMenuItem | null;
  readonly notifications: ConversationNotifications | null;
  readonly onCopyText: () => void;
  readonly onCopyLink: () => void;
  readonly onShare: () => void;
  readonly onInvite: () => void;
  readonly onToggleNotifications: (receiving: boolean) => void;
}

export const isReceivingNotifications = ({ preference, circleMode }: ConversationNotifications) => {
  if (preference === "following") return true;
  if (preference === "muted") return false;

  return circleMode === "all";
};

const notificationsReady = ({ preference, circleMode }: ConversationNotifications) =>
  preference !== "default" || circleMode !== undefined;

const group = (submenu: ReadonlyArray<NativeMenuItem>): ReadonlyArray<NativeMenuItem> =>
  submenu.length === 0 ? [] : [{ inline: true, label: "", submenu }];

const notificationItem = (
  notifications: ConversationNotifications,
  onToggle: (receiving: boolean) => void,
): NativeMenuItem => {
  const receiving = isReceivingNotifications(notifications);

  return {
    icon: receiving ? "bell-off" : "bell",
    label: receiving
      ? m.circles_post_notifications_turn_off()
      : m.circles_post_notifications_follow(),
    disabled: !notificationsReady(notifications),
    onPress: () => onToggle(receiving),
  };
};

export const conversationRowMenuItems = (options: ConversationRowMenuOptions) => {
  const share: ReadonlyArray<NativeMenuItem> = [
    ...(options.copyText === "hidden"
      ? []
      : [
          {
            icon: "copy" as const,
            label: m.circles_copy_text(),
            disabled: options.copyText === "disabled",
            onPress: options.onCopyText,
          },
        ]),
    { icon: "link", label: m.common_actions_copy_link(), onPress: options.onCopyLink },
    { icon: "share", label: m.common_actions_share_conversation(), onPress: options.onShare },
    ...Array.fromNullable(options.sharePublicly),
    ...(options.canInvite
      ? [
          {
            icon: "user-plus" as const,
            label: m.common_labels_invite_people(),
            onPress: options.onInvite,
          },
        ]
      : []),
  ];
  const state = Array.fromNullable(
    options.notifications === null
      ? null
      : notificationItem(options.notifications, options.onToggleNotifications),
  );

  return [...group(share), ...group(state)];
};
