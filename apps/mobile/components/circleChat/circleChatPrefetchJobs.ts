import type {
  CircleChatOpenTarget,
  ConversationPaneTarget,
} from "@/components/circleChat/circleChatPreload";
import type { PrefetchJob, PrefetchPriority } from "@/lib/prefetch/types";
import { Match } from "effect";
import { preloadDmChatOpen } from "@/components/dms/dmChatPreload";
import { preloadCircleChatOpen, preloadConversationPaneOpen } from "./circleChatPreload";

export const circleChatPrefetchKey = (target: CircleChatOpenTarget) =>
  Match.value(target).pipe(
    Match.discriminatorsExhaustive("kind")({
      read: ({ teamId, readEntryId, landing }) =>
        `circle-chat:read:${teamId}:${readEntryId ?? ""}:${landing ? 1 : 0}`,
      message: ({ teamId, messageId }) => `circle-chat:message:${teamId}:${messageId}`,
    }),
  );

export const circleChatPrefetchJob = (
  target: CircleChatOpenTarget,
  priority: PrefetchPriority = "intent",
): PrefetchJob => ({
  key: circleChatPrefetchKey(target),
  priority,
  run: (zero) => preloadCircleChatOpen({ zero, target }),
});

export const conversationPanePrefetchJob = (
  target: ConversationPaneTarget,
  priority: PrefetchPriority = "intent",
): PrefetchJob => ({
  key: `pane:${target.teamId}:${target.postId}`,
  priority,
  run: (zero) => preloadConversationPaneOpen({ zero, target }),
});

export const dmPrefetchJob = (
  partnerId: string,
  priority: PrefetchPriority = "intent",
): PrefetchJob => ({
  key: `dm:${partnerId}`,
  priority,
  run: (zero) => preloadDmChatOpen({ zero, target: partnerId }),
});
