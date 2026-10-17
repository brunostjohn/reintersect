import type { ChatMessageRow } from "@/components/chat/model/types";
import type { NativeMenuItem } from "@/components/native/types";
import { m } from "@reintersect/copy/messages";

export interface ChatMessageMenuInput {
  readonly row: ChatMessageRow;
  readonly canWrite: boolean;
  readonly canEdit: boolean;
  readonly canDelete: boolean;
  readonly extraItems: ReadonlyArray<NativeMenuItem>;
  readonly onReply: () => void;
  readonly onAddReaction?: () => void;
  readonly onShowReactions?: () => void;
  readonly onShowInChat?: () => void;
  readonly onOpenConversation?: () => void;
  readonly onCopyText: () => void;
  readonly onCopyLink: () => void;
  readonly onEdit: () => void;
  readonly onDelete: () => void;
}

export interface MenuAccessibilityAction {
  readonly name: string;
  readonly label: string;
  readonly run: () => void;
}

const group = (items: ReadonlyArray<NativeMenuItem>) =>
  items.length === 0 ? [] : [{ inline: true, label: "", submenu: items }];

const when = (enabled: boolean, item: NativeMenuItem) => (enabled ? [item] : []);

const whenGiven = (action: (() => void) | undefined, item: Omit<NativeMenuItem, "onPress">) =>
  action === undefined ? [] : [{ ...item, onPress: action }];

export const chatMessageMenuItems = ({
  row,
  canWrite,
  canEdit,
  canDelete,
  extraItems,
  onReply,
  onAddReaction,
  onShowReactions,
  onShowInChat,
  onOpenConversation,
  onCopyText,
  onCopyLink,
  onEdit,
  onDelete,
}: ChatMessageMenuInput) => {
  const primary: ReadonlyArray<NativeMenuItem> = [
    ...whenGiven(onAddReaction, { label: m.common_actions_add_reaction(), icon: "smile-plus" }),
    ...when(canWrite, { label: m.common_actions_reply(), icon: "reply", onPress: onReply }),
    ...whenGiven(row.reactions.length === 0 ? undefined : onShowReactions, {
      label: m.mobile_chat_message_reactions(),
      icon: "users",
    }),
    ...whenGiven(onShowInChat, {
      label: m.circle_chat_stream_action_show_in_chat(),
      icon: "message-square-text",
    }),
    ...whenGiven(row.conversation === null ? undefined : onOpenConversation, {
      label: m.circle_chat_stream_action_open_conversation(),
      icon: "panel-right-open",
    }),
    ...when(row.plainText.trim() !== "", {
      label: m.circles_copy_text(),
      icon: "copy",
      onPress: onCopyText,
    }),
    { label: m.common_actions_copy_link(), icon: "link", onPress: onCopyLink },
  ];

  const ownership = [
    ...when(canEdit, { label: m.common_actions_edit(), icon: "pencil", onPress: onEdit }),
    ...when(canDelete, {
      label: m.common_actions_delete(),
      icon: "trash",
      destructive: true,
      onPress: onDelete,
    }),
  ];

  return [...group(primary), ...extraItems, ...group(ownership)];
};

const leafItems = (items: ReadonlyArray<NativeMenuItem>): ReadonlyArray<NativeMenuItem> =>
  items.flatMap((item) => {
    if (item.inline === true && item.submenu !== undefined) return leafItems(item.submenu);
    if (item.submenu !== undefined || item.disabled === true || item.onPress === undefined) {
      return [];
    }

    return [item];
  });

export const menuAccessibilityActions = (items: ReadonlyArray<NativeMenuItem>) =>
  leafItems(items).flatMap(({ label, onPress }, index) =>
    onPress === undefined ? [] : [{ name: `menu-${index}`, label, run: onPress }],
  );
