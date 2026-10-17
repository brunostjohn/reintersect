import type { Post } from "@/components/posts/postContext";
import type { ConversationEvent } from "@/components/posts/TimelineRow";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { Array } from "effect";
import { useMemo } from "react";
import { legacyConversationPage } from "@/components/posts/conversationPrefetch";
import { ZERO_LIST_PAGE_SIZE } from "@/components/zero";
import { useGrowPagination } from "@/hooks/useGrowPagination";

type ReplyAuthor = NonNullable<ConversationEvent["reply"]>["author"];

const NO_EVENTS: readonly ConversationEvent[] = [];

export interface ConversationEventsOptions {
  post: Post | undefined;
  replyId: string | undefined;
}

const threadAuthorsOf = (events: readonly ConversationEvent[]) =>
  new Map(
    events.flatMap(({ reply }): [string, ReplyAuthor][] =>
      reply && reply.repliesToId == null ? [[reply.id, reply.author]] : [],
    ),
  );

export const useConversationEvents = ({ post, replyId }: ConversationEventsOptions) => {
  const [targetEvent] = useQuery(
    post && replyId
      ? queries.events.conversationEventByRowKey({
          postId: post.id,
          teamId: post.teamId,
          rowKey: replyId,
        })
      : undefined,
  );
  const start = targetEvent ? { id: targetEvent.id, sortPath: targetEvent.sortPath } : null;
  const later = useGrowPagination({
    pageSize: ZERO_LIST_PAGE_SIZE,
    query: (limit) =>
      post !== undefined &&
      legacyConversationPage({
        postId: post.id,
        teamId: post.teamId,
        dir: "forward",
        start,
        limit,
      }),
  });
  const earlier = useGrowPagination({
    pageSize: ZERO_LIST_PAGE_SIZE,
    query: (limit) =>
      post !== undefined &&
      start !== null &&
      legacyConversationPage({
        postId: post.id,
        teamId: post.teamId,
        dir: "backward",
        start,
        limit,
      }),
  });
  const laterRows: readonly ConversationEvent[] | undefined = later.rows;
  const earlierRows: readonly ConversationEvent[] | undefined =
    start === null ? undefined : earlier.rows;
  const earlierCount = earlierRows?.length ?? 0;
  const events = useMemo(() => {
    const laterEvents = laterRows ?? NO_EVENTS;

    if (earlierRows === undefined || earlierRows.length === 0) return laterEvents;

    return [...Array.reverse(earlierRows), ...laterEvents];
  }, [earlierRows, laterRows]);
  const threadAuthors = useMemo(() => threadAuthorsOf(events), [events]);

  return {
    earlier,
    earlierSettled: start === null || earlierCount > 0 || earlier.details?.type !== "unknown",
    events,
    hasTargetEvent: targetEvent !== undefined,
    later,
    requestEarlier: () => {
      if (start !== null) earlier.requestMore();
    },
    targetIndex: earlierCount,
    threadAuthors,
  };
};
