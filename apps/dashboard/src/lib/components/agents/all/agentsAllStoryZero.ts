import type { AgentConversationFilter } from "@reintersect/zero";
import type { StoryRows } from "$lib/components/ui/settings/parts/publicLinks/publicLinksStoryZero";
import type { AgentConversationRow } from "./types";
import { AGENT_CONVERSATION_FILTER_COUNT_LIMIT } from "@reintersect/zero";
import { conversationTurnState } from "@reintersect/zero/helpers";
import { Order } from "effect";
import { COMPLETE, UNKNOWN } from "$lib/components/agents/storyZero";
import { storyList } from "$lib/components/ui/settings/parts/publicLinks/publicLinksStoryZero";
import { STORY_ZERO_SESSION } from "$lib/components/zero/storyZero";

const newestFirst = Order.mapInput(
  Order.reverse(Order.number),
  (row: AgentConversationRow) => row.lastMessageAt,
);

const isShared = (row: AgentConversationRow) =>
  (row.sharedWithMembers?.length ?? 0) + (row.sharedWithCircles?.length ?? 0) > 0;

export const matchesAgentConversationFilter = (
  row: AgentConversationRow,
  filter: AgentConversationFilter | undefined,
) => {
  if (filter === "archived") return row.archivedAt !== null;
  if (row.archivedAt !== null) return false;
  if (filter === "running") return conversationTurnState(row).ongoingStreamId !== null;
  if (filter === "failed") return conversationTurnState(row).hasError;
  if (filter === "sharedWithMe") return row.memberId !== STORY_ZERO_SESSION.memberId;
  if (filter === "sharedByMe") return row.memberId === STORY_ZERO_SESSION.memberId && isShared(row);

  return true;
};

export const agentConversationStoryViews = (
  rows: StoryRows<AgentConversationRow>,
  pinnedIds: ReadonlyArray<string> = [],
) => {
  const lists = new Map<string, ReturnType<typeof storyList<AgentConversationRow>>>();

  const listFor = (filter: AgentConversationFilter | undefined) => {
    const key = filter ?? "all";
    const cached = lists.get(key);

    if (cached !== undefined) return cached;

    const matching =
      rows === "loading" || rows === "error"
        ? rows
        : rows.filter((row) => matchesAgentConversationFilter(row, filter));
    const list = storyList({ rows: matching, newestFirst });
    lists.set(key, list);

    return list;
  };

  return (queryName: string | undefined, args: unknown) => {
    const filter = (args as { filter?: AgentConversationFilter } | undefined)?.filter;

    if (queryName === "ai.conversations") return listFor(filter).page(args);
    if (queryName === "ai.conversationFilterCount") {
      return listFor(filter).page({
        limit: AGENT_CONVERSATION_FILTER_COUNT_LIMIT,
        dir: "backward",
        start: null,
      });
    }
    if (queryName === "ai.listedConversation") return listFor(filter).single(args);
    if (queryName === "ai.pinnedConversations") {
      return {
        current:
          rows === "loading" || rows === "error"
            ? []
            : pinnedIds.flatMap((conversationId, index) =>
                rows
                  .filter(({ id }) => id === conversationId)
                  .map((conversation) => ({
                    id: `pin-${conversationId}`,
                    conversationId,
                    position: `a${index}`,
                    conversation,
                  })),
              ),
        details: COMPLETE,
      };
    }

    return { current: undefined, details: UNKNOWN };
  };
};
