import type { TopicSource } from "#mutations/circleChat/types";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Array, Clock, Effect, HashSet, Match, Option, pipe } from "effect";
import { builder } from "#builder";
import { lockCirclePosts } from "#mutations/circleChat/access";
import { type AttachCallTopicsArgsSchema, newConversationKey } from "#mutations/circleChat/schemas";
import { createMachineConversation, liveConversationIds } from "#mutations/circleChat/structuring";
import { adjustPostCounts } from "#mutations/turnState";

type TopicAttachmentArgs = typeof AttachCallTopicsArgsSchema.Type;

interface AttachTopicEventsOptions
  extends Pick<TopicAttachmentArgs, "teamId" | "newConversations" | "topics"> {
  readonly source: TopicSource;
}

const existingTopicEvent = (source: TopicSource, postId: string, index: number) =>
  Match.value(source).pipe(
    Match.discriminatorsExhaustive("kind")({
      call: ({ callId }) =>
        builder.teamMessageBoardPostEvent
          .where("rootPostId", "=", postId)
          .where("callId", "=", callId)
          .where("callTopicIndex", "=", index)
          .one(),
      memo: ({ memoId }) =>
        builder.teamMessageBoardPostEvent
          .where("rootPostId", "=", postId)
          .where("voiceMemoId", "=", memoId)
          .where("voiceMemoTopicIndex", "=", index)
          .one(),
    }),
  );

const topicEventFields = (source: TopicSource, index: number) =>
  Match.value(source).pipe(
    Match.discriminatorsExhaustive("kind")({
      call: ({ callId }) => ({ kind: "callTopic" as const, callId, callTopicIndex: index }),
      memo: ({ memoId }) => ({
        kind: "voiceMemoTopic" as const,
        voiceMemoId: memoId,
        voiceMemoTopicIndex: index,
      }),
    }),
  );

export const attachTopicEvents = Effect.fn("circleChat.attachTopicEvents")(function* ({
  teamId,
  source,
  newConversations,
  topics,
}: AttachTopicEventsOptions) {
  const tx = yield* TransactionService;
  const now = yield* Clock.currentTimeMillis;

  const liveTargets = yield* liveConversationIds(
    teamId,
    Array.map(topics, ({ conversation }) => conversation),
  );
  const attachable = Array.filter(
    topics,
    ({ conversation }) =>
      HashSet.has(liveTargets, conversation) || newConversationKey(conversation) !== undefined,
  );

  yield* lockCirclePosts(teamId, Array.fromIterable(liveTargets));

  const created = yield* Effect.forEach(
    Array.dedupe(
      Array.filterMap(attachable, ({ conversation }) =>
        Option.fromNullable(newConversationKey(conversation)),
      ),
    ),
    (key) =>
      createMachineConversation({ teamId, key, newConversations, createdAt: now }).pipe(
        Effect.map((postId) => [key, postId] as const),
      ),
  );
  const attached = yield* Effect.forEach(
    attachable,
    Effect.fn("circleChat.attachTopicEvent")(function* ({ index, conversation, eventId }) {
      const key = newConversationKey(conversation);
      const postId = pipe(
        Array.findFirst(created, ([createdKey]) => createdKey === key),
        Option.match({
          onNone: () => conversation,
          onSome: ([, createdPostId]) => createdPostId,
        }),
      );
      const existing = yield* tx.run(existingTopicEvent(source, postId, index));

      if (existing !== undefined) return Option.none<string>();

      yield* tx.mutate.teamMessageBoardPostEvent.insert({
        id: eventId,
        rootPostId: postId,
        parentId: null,
        sortPath: eventId,
        ...topicEventFields(source, index),
      });
      yield* adjustPostCounts({ postId, commentDelta: 0, eventDelta: 1 });

      return Option.some(postId);
    }),
  );

  return {
    attachedPostIds: Array.dedupe(Array.getSomes(attached)),
    createdPostIds: Array.map(created, ([, postId]) => postId),
  };
});
