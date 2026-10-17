import type { ChatReactions, MessageReactionSource } from "@/components/chat/model/surface";
import type { ChatMenuRow } from "@/components/chat/model/types";
import type { ChatRowCallbacks } from "@/components/chat/rows/types";
import type { CircleChatConversationSource } from "@/lib/analytics";
import { useRouter } from "expo-router";
import { useLayoutEffect, useRef, useState } from "react";
import { joinCall } from "@/components/calls/joinCall";
import { reactedWith } from "@/components/chat/actions/quickReactions";
import { profileMemberId } from "@/components/chat/rows/profileMember";
import { useEmojiPicker } from "@/components/emoji/EmojiPickerProvider";
import { useProfileCard } from "@/components/profileCard/ProfileCardProvider";
import { useMyMemberId } from "@/lib/member";
import { useAnchorReactions } from "./useAnchorReactions";

interface CircleChatRowCallbacksOptions {
  readonly teamId: string;
  readonly teamSlug: string;
  readonly reactions: ChatReactions;
  readonly scrollToKey: (key: string) => void;
  readonly openConversation: (postId: string, from: CircleChatConversationSource) => void;
}

export const useCircleChatRowCallbacks = ({
  teamId,
  teamSlug,
  reactions,
  scrollToKey,
  openConversation,
}: CircleChatRowCallbacksOptions) => {
  const router = useRouter();
  const profileCard = useProfileCard();
  const { pickEmoji } = useEmojiPicker();
  const memberId = useMyMemberId();
  const anchors = useAnchorReactions(teamId);

  const react = (row: ChatMenuRow, emoji: string, source: MessageReactionSource) => {
    if (row.kind === "message") reactions.react({ message: row, emoji, source });
    else anchors.react({ anchor: row, emoji, source });
  };

  const unreact = (row: ChatMenuRow, emoji: string) => {
    if (row.kind === "message") reactions.unreact({ message: row, emoji });
    else anchors.unreact({ anchor: row, emoji });
  };

  const handlers: ChatRowCallbacks = {
    onPressAuthor: ({ identity }) => {
      const authorMemberId = profileMemberId(identity);
      if (authorMemberId !== null) profileCard.open({ memberId: authorMemberId });
    },
    onPressReplyTarget: ({ messageId }) => scrollToKey(messageId),
    onToggleReaction: (row, emoji, reacted) => {
      if (reacted) unreact(row, emoji);
      else react(row, emoji, "reaction_chip");
    },
    onAddReaction: (row) =>
      pickEmoji(
        (emoji) => {
          if (!reactedWith({ reactions: row.reactions, emoji, memberId })) {
            react(row, emoji, "reaction_picker");
          }
        },
        { customEmoji: "reaction", teamId },
      ),
    onOpenConversation: ({ conversation }) =>
      openConversation(conversation.conversationId, "anchor"),
    onPressStatus: (_status, conversationId) =>
      router.push({ pathname: "/conversation/[id]", params: { id: conversationId } }),
    onJoinCall: ({ callId, postId }) =>
      void joinCall({ callId, postId, teamSlug, source: "direct" }),
    onOpenSummary: ({ callId }) =>
      router.push({ pathname: "/call/[callId]/summary", params: { callId } }),
  };

  const latest = useRef(handlers);

  useLayoutEffect(() => {
    latest.current = handlers;
  });

  const [callbacks] = useState<ChatRowCallbacks>(() => ({
    onPressAuthor: (author) => latest.current.onPressAuthor(author),
    onPressReplyTarget: (target) => latest.current.onPressReplyTarget(target),
    onToggleReaction: (row, emoji, reacted) => latest.current.onToggleReaction(row, emoji, reacted),
    onAddReaction: (row) => latest.current.onAddReaction(row),
    onOpenConversation: (row) => latest.current.onOpenConversation(row),
    onPressStatus: (status, conversationId) => latest.current.onPressStatus(status, conversationId),
    onJoinCall: (call) => latest.current.onJoinCall(call),
    onOpenSummary: (call) => latest.current.onOpenSummary(call),
  }));

  return callbacks;
};
