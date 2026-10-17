import type { CircleChatPaneEventRow } from "@reintersect/zero";
import type { ChatReplyTarget, ChatSurface } from "@/components/chat/model/surface";
import type { ChatMessageRow } from "@/components/chat/model/types";
import type { ChatRowSlots } from "@/components/chat/rows/types";
import type { PaneActions, PaneWhy } from "./paneContext";
import { chatMessagePath } from "@reintersect/effect/schema";
import { Array, Option } from "effect";
import { useRouter } from "expo-router";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { useChatMessageEditSheet } from "@/components/chat/actions/useChatMessageEditSheet";
import { useChatExtraMenuItems } from "@/components/chat/extras/chatExtrasContext";
import { useCircleChatExtras } from "@/components/chat/extras/useChatExtras";
import { useSurfaceReactions } from "@/components/chat/model/surfaceHooks";
import { replyTargetOf } from "@/components/circleChat/circleStreamRows";
import { createCircleChatSurface } from "@/components/circleChat/circleSurface";
import { ChatReplyHint } from "@/components/circleChat/machine/ChatReplyHint";
import { useMachineArrivals } from "@/components/circleChat/machine/useMachineArrivals";
import { useCircleChatRowCallbacks } from "@/components/circleChat/useCircleChatRowCallbacks";
import { useOpenCircleConversation } from "@/components/circleChat/useOpenCircleConversation";
import { useDismissedReplyHints } from "@/components/posts/dismissedReplyHints";
import { useActiveMemberIds } from "@/lib/member";
import { paneMessageCache } from "./paneMessages";

interface PaneInteractionOptions {
  readonly teamId: string;
  readonly teamSlug: string;
  readonly postId: string;
  readonly rows: ReadonlyArray<CircleChatPaneEventRow>;
  readonly jumpTo: (key: string) => void;
}

export const usePaneInteraction = ({
  teamId,
  teamSlug,
  postId,
  rows,
  jumpTo,
}: PaneInteractionOptions) => {
  const router = useRouter();
  const { memberId, userId } = useActiveMemberIds();
  const [replyTarget, setReplyTarget] = useState<ChatReplyTarget | null>(null);
  const [why, setWhy] = useState<PaneWhy | null>(null);
  const surface = useMemo(
    (): ChatSurface => ({
      ...createCircleChatSurface({ teamId, teamSlug, postId }),
      useExtraMenuItems: useChatExtraMenuItems,
    }),
    [teamId, teamSlug, postId],
  );
  const reactions = useSurfaceReactions(surface);
  const openConversation = useOpenCircleConversation(teamId);
  const callbacks = useCircleChatRowCallbacks({
    teamId,
    teamSlug,
    reactions,
    scrollToKey: jumpTo,
    openConversation,
  });
  const editMessage = useChatMessageEditSheet({
    surface,
    webPath: ({ messageId }) => chatMessagePath({ teamSlug, messageId }),
  });
  const extras = useCircleChatExtras({ teamId, corrections: false, onJumpToMessage: jumpTo });
  const { renderExtras } = extras;
  const messageOf = useMemo(
    () => paneMessageCache({ viewerId: memberId, teamSlug }),
    [memberId, teamSlug],
  );
  const messages = useMemo(
    () => Array.filterMap(rows, (event) => Option.fromNullable(messageOf(event))),
    [rows, messageOf],
  );
  const arrivals = useMachineArrivals(messages);
  const dismissedHints = useDismissedReplyHints(userId);

  const showInChat = ({ messageId }: ChatMessageRow) =>
    router.dismissTo({
      pathname: "/circle/[slug]",
      params: { slug: teamSlug, message: messageId, view: "chat" },
    });

  const handlers = { editMessage, showInChat };
  const latest = useRef(handlers);

  useLayoutEffect(() => {
    latest.current = handlers;
  });

  const actions = useMemo(
    (): PaneActions => ({
      surface,
      callbacks,
      onReply: (row) => setReplyTarget(replyTargetOf(row)),
      onEdit: (row) => latest.current.editMessage(row),
      onShowInChat: (row) => latest.current.showInChat(row),
      onWhy: setWhy,
    }),
    [surface, callbacks],
  );

  const slots = useMemo(
    (): ChatRowSlots => ({
      renderHint: (row) =>
        row.hint === null || dismissedHints.includes(row.messageId) ? null : (
          <ChatReplyHint
            key={row.messageId}
            hint={row.hint}
            messageId={row.messageId}
            filing={row.filing}
            surface="pane"
            arrivals={arrivals.hints}
          />
        ),
      renderExtras,
    }),
    [arrivals, dismissedHints, renderExtras],
  );

  return {
    surface,
    actions,
    slots,
    extras,
    dismissedHints,
    messageOf,
    replyTarget,
    clearReply: () => setReplyTarget(null),
    why,
    openWhy: setWhy,
    closeWhy: () => setWhy(null),
  };
};
