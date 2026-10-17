import type {
  CircleChatRelatedCardRow,
  CircleChatStreamCardRow,
  CircleChatStreamRow,
} from "@reintersect/zero";
import type { ChatWindow } from "@/hooks/chat/types";
import type { StreamLookupEntries } from "./streamCardKeys";
import { useZero } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { useMemo } from "react";
import { sameSnapshot } from "@/hooks/chat/chatSnapshot";
import { CHAT_QUERY_TTL, toChatView } from "@/hooks/chat/useChatWindow";
import { useSnapshotHold } from "./snapshotHold";
import { streamConversationIds, streamRelatedIds } from "./streamCardKeys";
import { resolvesAll, useStreamLookups } from "./streamLookups";

const LOOKUP_OPTIONS = { ttl: CHAT_QUERY_TTL };

interface ConversationCardsOptions {
  readonly teamId: string;
  readonly postIds: ReadonlyArray<string>;
}

export const useConversationCards = ({ teamId, postIds }: ConversationCardsOptions) => {
  const zero = useZero();

  return useStreamLookups<CircleChatStreamCardRow>({
    scope: teamId,
    keys: postIds,
    open: (postId) => {
      const view = zero.materialize(
        queries.circleChat.streamCard({ teamId, postId }),
        LOOKUP_OPTIONS,
      );
      zero.flushQueryChanges();

      return toChatView(view);
    },
  });
};

interface StreamCardsOptions {
  readonly teamId: string;
  readonly rows: StreamLookupEntries;
}

export const useStreamCards = ({ teamId, rows }: StreamCardsOptions) => {
  const zero = useZero();
  const conversationIds = useMemo(() => streamConversationIds(rows), [rows]);
  const relatedIds = useMemo(() => streamRelatedIds(rows), [rows]);
  const cards = useConversationCards({ teamId, postIds: conversationIds });
  const related = useStreamLookups<CircleChatRelatedCardRow>({
    scope: teamId,
    keys: relatedIds,
    open: (postId) => {
      const view = zero.materialize(queries.circleChat.relatedCard({ postId }), LOOKUP_OPTIONS);
      zero.flushQueryChanges();

      return toChatView(view);
    },
  });

  const resolves = (entries: StreamLookupEntries) =>
    resolvesAll(cards.resolved, streamConversationIds(entries)) &&
    resolvesAll(related.resolved, streamRelatedIds(entries));

  return { cards: cards.rows, related: related.rows, resolves };
};

interface HeldStreamWindowOptions {
  readonly teamId: string;
  readonly chatWindow: ChatWindow<CircleChatStreamRow>;
}

export const useHeldStreamWindow = ({ teamId, chatWindow }: HeldStreamWindowOptions) => {
  const hold = useSnapshotHold({ scope: teamId, next: chatWindow, same: sameSnapshot });
  const heldRows = hold.held?.rows;
  const lookupRows = useMemo(
    () =>
      heldRows === undefined || heldRows === chatWindow.rows
        ? chatWindow.rows
        : [...heldRows, ...chatWindow.rows],
    [heldRows, chatWindow.rows],
  );
  const cards = useStreamCards({ teamId, rows: lookupRows });
  const resolved = chatWindow.status !== "ready" || cards.resolves(chatWindow.rows);
  const shown = hold.settle(resolved) ?? { ...chatWindow, status: "opening" as const };

  return { chatWindow: shown, cards: cards.cards, related: cards.related };
};
