import type { ActionConversation } from "@/components/agents/agentConversationActions";
import type { FavouritePlacement, Favourites } from "@/components/home/homeMenuSections";
import type { NativeMenuItem } from "@/components/native/types";
import { m } from "@reintersect/copy/messages";
import {
  CAN_PROMPT_RENAME,
  useAgentConversationActions,
} from "@/components/agents/agentConversationActions";
import { favouriteSection, menuSection } from "@/components/home/homeMenuSections";

interface AgentFavouriteMenuOptions {
  conversation: ActionConversation;
  isOwner: boolean;
  favourites: Favourites;
  placement: FavouritePlacement;
}

export const useAgentFavouriteMenu = ({
  conversation,
  isOwner,
  favourites,
  placement,
}: AgentFavouriteMenuOptions) => {
  const actions = useAgentConversationActions(conversation);

  const rename: NativeMenuItem = {
    icon: "pencil",
    label: m.common_actions_rename(),
    onPress: actions.rename,
  };
  const read: NativeMenuItem = {
    icon: actions.isRead ? "circle-dot" : "check",
    label: actions.isRead ? m.common_actions_mark_as_unread() : m.common_actions_mark_as_read(),
    onPress: actions.toggleRead,
  };
  const remove: NativeMenuItem = {
    destructive: true,
    icon: "trash-2",
    label: m.common_actions_delete(),
    onPress: actions.remove,
  };

  return [
    ...favouriteSection({
      favourites,
      placement,
      target: { _tag: "conversation", conversationId: conversation.id },
    }),
    ...menuSection([
      { icon: "link", label: m.common_actions_copy_link(), onPress: actions.copyLink },
      ...(actions.canMakeCopy
        ? [{ icon: "copy" as const, label: m.agents_menu_make_a_copy(), onPress: actions.makeCopy }]
        : []),
      ...(isOwner && CAN_PROMPT_RENAME ? [rename] : []),
      ...(actions.canToggleRead ? [read] : []),
      {
        icon: actions.isMuted ? "bell" : "bell-off",
        label: actions.isMuted
          ? m.common_actions_unmute_notifications()
          : m.common_actions_mute_notifications(),
        onPress: actions.toggleMute,
      },
    ]),
    ...menuSection(isOwner ? [remove] : []),
  ];
};
