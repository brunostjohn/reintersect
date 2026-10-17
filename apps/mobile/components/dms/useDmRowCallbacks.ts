import type { ChatSurface } from "@/components/chat/model/surface";
import type { ChatRowCallbacks } from "@/components/chat/rows/types";
import { useLayoutEffect, useRef, useState } from "react";
import { reactedWith } from "@/components/chat/actions/quickReactions";
import { useSurfaceReactions } from "@/components/chat/model/surfaceHooks";
import { profileMemberId } from "@/components/chat/rows/profileMember";
import { useEmojiPicker } from "@/components/emoji/EmojiPickerProvider";
import { useProfileCard } from "@/components/profileCard/ProfileCardProvider";
import { useMyMemberId } from "@/lib/member";

type DmSystemCallbacks = Omit<
  ChatRowCallbacks,
  | "onPressAuthor"
  | "onPressReplyTarget"
  | "onToggleReaction"
  | "onAddReaction"
  | "onOpenConversation"
  | "onPressStatus"
  | "onJoinCall"
  | "onOpenSummary"
>;

const unreachableInDms = () => undefined;

export interface DmRowCallbacksOptions {
  readonly surface: ChatSurface;
  readonly onJumpToMessage: (messageId: string) => void;
  readonly system: DmSystemCallbacks;
}

export const useDmRowCallbacks = ({ surface, onJumpToMessage, system }: DmRowCallbacksOptions) => {
  const profileCard = useProfileCard();
  const reactions = useSurfaceReactions(surface);
  const { pickEmoji } = useEmojiPicker();
  const memberId = useMyMemberId();

  const handlers: ChatRowCallbacks = {
    ...system,
    onPressAuthor: ({ identity }) => {
      const authorMemberId = profileMemberId(identity);
      if (authorMemberId !== null) profileCard.open({ memberId: authorMemberId });
    },
    onPressReplyTarget: ({ messageId }) => onJumpToMessage(messageId),
    onToggleReaction: (row, emoji, reacted) => {
      if (row.kind !== "message") return;
      if (reacted) {
        reactions.unreact({ message: row, emoji });
        return;
      }

      reactions.react({ message: row, emoji, source: "reaction_chip" });
    },
    onAddReaction: (row) => {
      if (row.kind !== "message") return;

      pickEmoji(
        (emoji) => {
          if (reactedWith({ reactions: row.reactions, emoji, memberId })) return;

          reactions.react({ message: row, emoji, source: "reaction_picker" });
        },
        { customEmoji: "reaction", teamId: surface.reactionTeamId },
      );
    },
    onOpenConversation: unreachableInDms,
    onPressStatus: unreachableInDms,
    onJoinCall: unreachableInDms,
    onOpenSummary: unreachableInDms,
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
    onJoinDmCall: (event) => latest.current.onJoinDmCall?.(event),
    onOpenDmRecap: (event) => latest.current.onOpenDmRecap?.(event),
    onCallBack: (event) => latest.current.onCallBack?.(event),
    onAnswerRsvp: (event, response) => latest.current.onAnswerRsvp?.(event, response),
    onRenameCall:
      system.onRenameCall === undefined
        ? undefined
        : (event) => latest.current.onRenameCall?.(event),
    onMoveCall: (event) => latest.current.onMoveCall?.(event),
    onCancelCall: (event) => latest.current.onCancelCall?.(event),
    onAnswerMove: (event, approve) => latest.current.onAnswerMove?.(event, approve),
    onOpenMovedConversation: (event, teamSlug) =>
      latest.current.onOpenMovedConversation?.(event, teamSlug),
  }));

  return callbacks;
};
