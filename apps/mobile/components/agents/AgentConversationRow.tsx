import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";
import type { NativeContextMenuItem } from "@/components/native/NativeContextMenu";
import type { useFavouriteActions } from "@/hooks/useFavouriteActions";
import { m } from "@reintersect/copy/messages";
import { BODY_EMOJI_LINE_HEIGHT, cn, Text } from "@reintersect/ui-react-native";
import { isGenerationActive } from "@reintersect/zero/mutations";
import { useRouter } from "expo-router";
import { BellOff, TriangleAlert } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { AgentAvatarStack, conversationShareCount } from "@/components/agents/AgentAvatarStack";
import { AgentConversationRowMeta } from "@/components/agents/AgentConversationRowMeta";
import { AgentSpinner } from "@/components/agents/AgentMessageParts";
import {
  CAN_PROMPT_RENAME,
  useAgentConversationActions,
} from "@/components/agents/agentConversationActions";
import {
  conversationDisplayTitle,
  conversationSubtitle,
  conversationUnreadDot,
  UNREAD_DOT_LABELS,
  type UnreadDotKind,
} from "@/components/agents/agentConversationMeta";
import { Blobatar } from "@/components/Blobatar";
import { Icon } from "@/components/native/Icon";
import { NativeContextMenu } from "@/components/native/NativeContextMenu";
import { clockTime } from "@/lib/calendarTime";

type Conversation = QueryResultType<typeof queries.ai.conversations>[number];

export interface AgentConversationRowProps {
  conversation: Conversation;
  myMemberId: string | undefined;
  favourites: ReturnType<typeof useFavouriteActions>;
}

interface RowMenuOptions {
  conversation: Conversation;
  isOwner: boolean;
  generating: boolean;
  favourites: AgentConversationRowProps["favourites"];
}

const useRowMenu = ({ conversation, isOwner, generating, favourites }: RowMenuOptions) => {
  const router = useRouter();
  const actions = useAgentConversationActions(conversation);
  const target = { _tag: "conversation" as const, conversationId: conversation.id };
  const saved = favourites.rowFor(target) !== undefined;
  const favouriteItem: NativeContextMenuItem = {
    label: saved ? m.mobile_home_favourites_remove() : m.sidebar_favourites_add(),
    onPress: () => favourites.toggle(target),
    icon: saved ? "heart-off" : "heart",
  };
  const readItem: NativeContextMenuItem = {
    label: actions.isRead ? m.common_actions_mark_as_unread() : m.common_actions_mark_as_read(),
    onPress: actions.toggleRead,
    icon: actions.isRead ? "circle-dot" : "check",
  };
  const muteItem: NativeContextMenuItem = {
    label: actions.isMuted
      ? m.common_actions_unmute_notifications()
      : m.common_actions_mute_notifications(),
    onPress: actions.toggleMute,
    icon: actions.isMuted ? "bell" : "bell-off",
  };
  const renameItem: NativeContextMenuItem = {
    label: m.common_actions_rename(),
    onPress: actions.rename,
    icon: "pencil",
  };
  const archiveItem: NativeContextMenuItem = {
    label: m.common_actions_archive(),
    onPress: actions.archive,
    icon: "archive",
  };
  const unarchiveItem: NativeContextMenuItem = {
    label: m.common_actions_unarchive(),
    onPress: actions.unarchive,
    icon: "archive-restore",
  };
  const deleteItem: NativeContextMenuItem = {
    label: m.common_actions_delete(),
    onPress: actions.remove,
    icon: "trash-2",
    destructive: true,
  };
  const ownerItems = actions.isArchived ? [unarchiveItem, deleteItem] : [archiveItem];

  const shareItem: NativeContextMenuItem = {
    label: m.common_actions_share(),
    onPress: () =>
      router.push({ pathname: "/agent/[id]", params: { id: conversation.id, share: "1" } }),
    icon: "share-2",
  };

  return [
    ...(favourites.ready ? [favouriteItem] : []),
    shareItem,
    { label: m.common_actions_copy_link(), onPress: actions.copyLink, icon: "link" as const },
    ...(actions.canMakeCopy
      ? [{ label: m.agents_menu_make_a_copy(), onPress: actions.makeCopy, icon: "copy" as const }]
      : []),
    ...(isOwner && CAN_PROMPT_RENAME && !generating ? [renameItem] : []),
    ...(actions.canToggleRead && !generating ? [readItem] : []),
    muteItem,
    ...(isOwner ? [{ label: "", inline: true, submenu: ownerItems }] : []),
  ];
};

interface IndicatorProps {
  conversation: Conversation;
  generating: boolean;
}

const RowIndicators = ({ conversation, generating }: IndicatorProps) => {
  const shared = conversationShareCount(conversation) > 0;
  const failed = conversation.hasError && !generating;

  if (!(shared || failed || generating || conversation.mutes)) return null;
  return (
    <View className="shrink-0 flex-row items-center gap-1.5">
      {shared ? <AgentAvatarStack conversation={conversation} /> : null}
      {conversation.mutes ? <Icon icon={BellOff} size={14} tone="secondary" /> : null}
      {generating ? <AgentSpinner /> : null}
      {failed ? <Icon icon={TriangleAlert} size={14} tone="destructive" /> : null}
    </View>
  );
};

const UnreadDot = ({ kind }: { kind: UnreadDotKind }) =>
  kind === "teammate" ? (
    <View className="-m-px size-2.5 rounded-full border border-foreground/30 bg-white dark:border-white/40" />
  ) : (
    <View className="size-2 rounded-full bg-brand-600 dark:bg-brand-300" />
  );

export const AgentConversationRow = ({
  conversation,
  myMemberId,
  favourites,
}: AgentConversationRowProps) => {
  const router = useRouter();
  const generating = isGenerationActive(conversation, Date.now());
  const unreadDot = conversationUnreadDot({ conversation, generating, myMemberId });
  const unread = unreadDot !== undefined;
  const title = conversationDisplayTitle(conversation.title ?? m.common_labels_new_chat());
  const subtitle = conversationSubtitle(conversation, generating);
  const menuItems = useRowMenu({
    conversation,
    isOwner: conversation.memberId === myMemberId,
    generating,
    favourites,
  });

  return (
    <NativeContextMenu items={menuItems} title={title}>
      <Pressable
        testID={`agentConversationRow-${conversation.id}`}
        accessibilityRole="button"
        accessibilityLabel={[title, subtitle, unreadDot && UNREAD_DOT_LABELS[unreadDot]()]
          .filter(Boolean)
          .join(", ")}
        onPress={() => router.push({ pathname: "/agent/[id]", params: { id: conversation.id } })}
        className="flex-row items-center px-4 py-3 active:bg-accent"
      >
        <Blobatar id={conversation.id} />
        <View className="ml-3 min-w-0 flex-1 gap-0.5">
          <View className="flex-row items-baseline gap-3">
            <Text
              numberOfLines={1}
              className={cn("min-w-0 flex-1 text-body", unread ? "font-semibold" : "font-medium")}
              style={{ lineHeight: BODY_EMOJI_LINE_HEIGHT }}
            >
              {title}
            </Text>
            <View className="shrink-0 flex-row-reverse items-center gap-1.5">
              <Text
                className={cn(
                  "text-footnote text-muted-foreground tabular-nums",
                  unread && "font-medium text-foreground",
                )}
              >
                {clockTime(conversation.lastMessageAt)}
              </Text>
              {unreadDot ? <UnreadDot kind={unreadDot} /> : null}
            </View>
          </View>
          <View className="min-h-5 flex-row items-center gap-3">
            <AgentConversationRowMeta conversation={conversation} />
            <RowIndicators conversation={conversation} generating={generating} />
          </View>
        </View>
      </Pressable>
    </NativeContextMenu>
  );
};
