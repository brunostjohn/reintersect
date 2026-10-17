import type { NativeMenuItem } from "@/components/native/types";
import type { AgentListConversation } from "./types";
import { m } from "@reintersect/copy/messages";
import { router } from "expo-router";
import {
  CAN_PROMPT_RENAME,
  useAgentConversationActions,
} from "@/components/agents/agentConversationActions";

interface AgentRowMenuOptions {
  readonly conversation: AgentListConversation;
  readonly saved: boolean;
  readonly favouritesReady: boolean;
  readonly toggleFavourite: (conversationId: string) => void;
  readonly isOwner: boolean;
  readonly generating: boolean;
  readonly untitled: boolean;
}

export const useAgentRowMenu = ({
  conversation,
  saved,
  favouritesReady,
  toggleFavourite,
  isOwner,
  generating,
  untitled,
}: AgentRowMenuOptions) => {
  const actions = useAgentConversationActions(conversation);

  const favouriteItem: NativeMenuItem = {
    label: saved ? m.sidebar_favourites_remove() : m.sidebar_favourites_add(),
    icon: saved ? "heart-off" : "heart",
    onPress: () => toggleFavourite(conversation.id),
  };
  const shareItem: NativeMenuItem = {
    label: m.common_actions_share(),
    icon: "share-2",
    onPress: () =>
      router.push({ pathname: "/agent/[id]", params: { id: conversation.id, share: "1" } }),
  };
  const copyLinkItem: NativeMenuItem = {
    label: m.common_actions_copy_link(),
    icon: "link",
    onPress: actions.copyLink,
  };
  const makeCopyItem: NativeMenuItem = {
    label: m.agents_menu_make_a_copy(),
    icon: "copy",
    onPress: actions.makeCopy,
  };
  const renameItem: NativeMenuItem = {
    label: m.common_actions_rename(),
    icon: "pencil",
    onPress: actions.rename,
  };
  const readItem: NativeMenuItem = {
    label: actions.isRead ? m.common_actions_mark_as_unread() : m.common_actions_mark_as_read(),
    icon: actions.isRead ? "circle-dot" : "check",
    onPress: actions.toggleRead,
  };
  const muteItem: NativeMenuItem = {
    label: actions.isMuted
      ? m.common_actions_unmute_notifications()
      : m.common_actions_mute_notifications(),
    icon: actions.isMuted ? "bell" : "bell-off",
    onPress: actions.toggleMute,
  };
  const ownerGroup: NativeMenuItem = {
    label: "",
    inline: true,
    submenu: actions.isArchived
      ? [
          {
            label: m.common_actions_unarchive(),
            icon: "archive-restore",
            onPress: actions.unarchive,
          },
          {
            label: m.common_actions_delete(),
            icon: "trash-2",
            destructive: true,
            onPress: actions.remove,
          },
        ]
      : [{ label: m.common_actions_archive(), icon: "archive", onPress: actions.archive }],
  };

  return [
    ...(favouritesReady ? [{ label: "", inline: true, submenu: [favouriteItem] }] : []),
    shareItem,
    copyLinkItem,
    ...(actions.canMakeCopy ? [makeCopyItem] : []),
    ...(isOwner && CAN_PROMPT_RENAME && !untitled ? [renameItem] : []),
    ...(actions.canToggleRead && !generating ? [readItem] : []),
    muteItem,
    ...(isOwner ? [ownerGroup] : []),
  ];
};
