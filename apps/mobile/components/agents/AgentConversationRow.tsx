/** @jsxImportSource react */
import type { PressableStateCallbackType } from "react-native";
import type { AgentListConversation, AgentRowContext } from "@/components/agents/list/types";
import { m } from "@reintersect/copy/messages";
import { conversationTurnState } from "@reintersect/zero/helpers";
import { isGenerationActive } from "@reintersect/zero/mutations";
import { router } from "expo-router";
import { BellOff } from "lucide-react-native";
import { memo } from "react";
import { Pressable, Text, View } from "react-native";
import { AgentConversationRowMeta } from "@/components/agents/AgentConversationRowMeta";
import {
  conversationDisplayTitle,
  conversationUnreadDot,
  UNREAD_DOT_LABELS,
} from "@/components/agents/agentConversationMeta";
import { agentOutcome } from "@/components/agents/list/agentOutcome";
import { AGENT_ROW_SCHEMED, agentRowStyles } from "@/components/agents/list/agentRowStyles";
import { outcomeLine } from "@/components/agents/list/outcomeLine";
import { RowStatusGlyph, rowStatusLabel } from "@/components/agents/list/RowStatusGlyph";
import { conversationTitle, isUntitledConversation } from "@/components/agents/list/rowTitle";
import { conversationSharedWithCount, ShareFaces } from "@/components/agents/list/ShareFaces";
import { UnreadMark } from "@/components/agents/list/UnreadMark";
import { useAgentRowMenu } from "@/components/agents/list/useAgentRowMenu";
import { RowMenuButton } from "@/components/circlesAll/AllListRowParts";
import { RowUpgradeScope } from "@/components/lists/rowUpgrades";
import { Icon } from "@/components/native/Icon";
import { NativeContextMenu } from "@/components/native/NativeContextMenu";
import { compactTime } from "@/components/posts/compactTime";
import { useResolvedScheme } from "@/hooks/useTheme";
import { agentSeeds } from "@/lib/routeSeeds";

export interface AgentConversationRowProps {
  conversation: AgentListConversation;
  context: AgentRowContext;
  saved: boolean;
}

const sameRowProps = (prev: AgentConversationRowProps, next: AgentConversationRowProps) =>
  prev.conversation === next.conversation &&
  prev.saved === next.saved &&
  prev.context.now === next.context.now &&
  prev.context.myMemberId === next.context.myMemberId &&
  prev.context.favouritesReady === next.context.favouritesReady &&
  prev.context.toggleFavourite === next.context.toggleFavourite &&
  prev.context.prefetch === next.context.prefetch;

interface TitleStyleOptions {
  unread: boolean;
  untitled: boolean;
}

const titleStyleKey = ({ unread, untitled }: TitleStyleOptions) => {
  if (untitled) return unread ? "titleUntitledUnread" : "titleUntitled";

  return unread ? "titleUnread" : "title";
};

const ConversationRow = ({ conversation, context, saved }: AgentConversationRowProps) => {
  const scheme = useResolvedScheme();
  const schemed = AGENT_ROW_SCHEMED[scheme];
  const turn = conversationTurnState(conversation);
  const generating = isGenerationActive(turn, Date.now());
  const status = { kind: conversation.conversationType, generating, failed: turn.hasError };
  const unreadDot = conversationUnreadDot({
    conversation,
    generating,
    myMemberId: context.myMemberId,
  });
  const untitled = isUntitledConversation(conversation.title);
  const title = conversationDisplayTitle(conversationTitle(conversation.title));
  const outcome = agentOutcome({ conversation: { ...conversation, ...turn }, generating });
  const muted = Boolean(conversation.mutes);
  const time = compactTime(conversation.lastMessageAt, context.now);
  const menuItems = useAgentRowMenu({
    conversation,
    saved,
    favouritesReady: context.favouritesReady,
    toggleFavourite: context.toggleFavourite,
    isOwner: conversation.memberId === context.myMemberId,
    generating,
    untitled,
  });
  const label = [
    rowStatusLabel(status),
    title,
    unreadDot && UNREAD_DOT_LABELS[unreadDot](),
    outcomeLine(outcome),
    muted && m.common_status_notifications_muted(),
    time,
  ]
    .filter(Boolean)
    .join(", ");
  const rowStyle = ({ pressed }: PressableStateCallbackType) =>
    pressed ? schemed.rowPressed : agentRowStyles.row;

  return (
    <RowUpgradeScope>
      <NativeContextMenu items={menuItems} title={title}>
        <Pressable
          testID={`agentConversationRow-${conversation.id}`}
          accessibilityRole="button"
          accessibilityLabel={label}
          onPressIn={() => context.prefetch(conversation)}
          onPress={() => {
            agentSeeds.remember(conversation.id, {
              title: conversation.title,
              conversationType: conversation.conversationType,
            });
            router.push({ pathname: "/agent/[id]", params: { id: conversation.id } });
          }}
          style={rowStyle}
        >
          <View style={agentRowStyles.body}>
            <View style={agentRowStyles.titleLine}>
              <Text
                numberOfLines={2}
                lineBreakStrategyIOS="push-out"
                style={schemed[titleStyleKey({ unread: Boolean(unreadDot), untitled })]}
              >
                <RowStatusGlyph {...status} />
                {title}
              </Text>
              {unreadDot ? <UnreadMark kind={unreadDot} scheme={scheme} /> : null}
            </View>
            <AgentConversationRowMeta outcome={outcome} scheme={scheme} />
          </View>
          <View style={agentRowStyles.trailing}>
            {muted ? <Icon icon={BellOff} size={14} tone="secondary" /> : null}
            {conversationSharedWithCount(conversation) > 0 ? (
              <ShareFaces conversation={conversation} />
            ) : null}
            <Text
              lineBreakStrategyIOS="push-out"
              style={unreadDot ? schemed.timeUnread : schemed.time}
            >
              {time}
            </Text>
          </View>
          <RowMenuButton
            items={menuItems}
            title={title}
            accessibilityLabel={m.common_a11y_conversation_actions()}
          />
        </Pressable>
      </NativeContextMenu>
    </RowUpgradeScope>
  );
};

export const AgentConversationRow = memo(ConversationRow, sameRowProps);
