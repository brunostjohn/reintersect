import type { Post } from "@/components/posts/postContext";
import type { ConversationEvent } from "@/components/posts/TimelineRow";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { Array } from "effect";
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
      queries.events.conversationEvents({
        dir: "forward",
        limit,
        postId: post.id,
        teamId: post.teamId,
        start,
        inclusive: start !== null,
      }),
  });
  const earlier = useGrowPagination({
    pageSize: ZERO_LIST_PAGE_SIZE,
    query: (limit) =>
      post !== undefined &&
      start !== null &&
      queries.events.conversationEvents({
        dir: "backward",
        limit,
        postId: post.id,
        teamId: post.teamId,
        start,
        inclusive: false,
      }),
  });
  const laterEvents: readonly ConversationEvent[] = later.rows ?? NO_EVENTS;
  const earlierEvents =
    start === null || earlier.rows === undefined ? NO_EVENTS : Array.reverse(earlier.rows);
  const events = earlierEvents.length === 0 ? laterEvents : [...earlierEvents, ...laterEvents];

  return {
    earlier,
    earlierSettled:
      start === null || earlierEvents.length > 0 || earlier.details?.type !== "unknown",
    events,
    hasTargetEvent: targetEvent !== undefined,
    later,
    requestEarlier: () => {
      if (start !== null) earlier.requestMore();
    },
    targetIndex: earlierEvents.length,
    threadAuthors: threadAuthorsOf(events),
  };
};
