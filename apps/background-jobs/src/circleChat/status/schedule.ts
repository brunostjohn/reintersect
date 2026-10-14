import type {
  ConversationStatusEvent,
  ConversationStatusEventPayload,
} from "#circleChat/status/schema";
import { PrismaService } from "@reintersect/database";
import { Array, Effect } from "effect";
import { CircleChatScheduling } from "#circleChat/scheduling";

const enqueueStatusEvent = Effect.fn("circleChat.status.enqueue")(function* (
  payload: ConversationStatusEventPayload,
) {
  const scheduling = yield* Effect.serviceOption(CircleChatScheduling);

  yield* Effect.transposeMapOption(scheduling, ({ statusEvent }) => statusEvent(payload));
});

export const scheduleConversationStatusEvent = Effect.fn("circleChat.status.schedule")(function* (
  payload: ConversationStatusEventPayload,
) {
  const db = yield* PrismaService;

  const card = yield* db.conversationCard.findFirst({
    where: {
      id: payload.postId,
      teamId: payload.teamId,
      team: { kind: "chat" },
      post: { mergedIntoPostId: null },
    },
    select: { id: true },
  });

  if (card === null) return;

  yield* enqueueStatusEvent(payload);
});

export interface StatusEventForPostsOptions {
  readonly postIds: ReadonlyArray<string>;
  readonly event: ConversationStatusEvent;
  readonly atMs: number;
}

export const scheduleStatusEventForPosts = Effect.fn("circleChat.status.scheduleForPosts")(
  function* ({ postIds, event, atMs }: StatusEventForPostsOptions) {
    const db = yield* PrismaService;

    if (!Array.isNonEmptyReadonlyArray(postIds)) return;

    const cards = yield* db.conversationCard.findMany({
      where: {
        id: { in: Array.dedupe(postIds) },
        team: { kind: "chat" },
        post: { mergedIntoPostId: null },
      },
      select: { id: true, teamId: true },
    });

    yield* Effect.forEach(
      cards,
      ({ id, teamId }) => enqueueStatusEvent({ teamId, postId: id, event, atMs }),
      { discard: true },
    );
  },
);
