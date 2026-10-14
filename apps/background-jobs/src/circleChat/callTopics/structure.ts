import type { TopicPlan } from "#circleChat/callTopics/match";
import type { CallTopicsPayload } from "#circleChat/callTopics/schema";
import { CallSummarySchema } from "@reintersect/calls";
import { newConversationRef } from "@reintersect/chat-structuring/contract";
import { PrismaService } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { circleChatSystemMutators } from "@reintersect/zero/mutations";
import { ServerZero } from "@reintersect/zero/server";
import { Array, Clock, Effect, Either, HashSet, Option, Schema } from "effect";
import { normalizeVoiceTitle } from "#chatImport/titleVoiceCheck";
import { ensureAgentActor } from "#circleAgent/actor";
import { CALL_TOPIC_SEARCH_LIMIT, planTopics, topicQueries } from "#circleChat/callTopics/match";
import { captureConversationsStartedBy } from "#circleChat/conversationStarted";
import { DormantCardSearch } from "#circleChat/load/retrieval";
import { machinePostId } from "#circleChat/place/apply";
import { openCircle } from "#circleChat/place/circle";
import { scheduleConversationStatusEvent } from "#circleChat/status/schedule";

const topicKey = (index: number) => `topic-${index}`;

const loadSummarizedCall = Effect.fn("circleChat.callTopics.loadCall")(function* ({
  teamId,
  callId,
  transcriptVersion,
}: CallTopicsPayload) {
  const db = yield* PrismaService;

  const call = yield* db.call.findFirst({
    where: {
      id: callId,
      teamId,
      summaryTranscriptVersion: transcriptVersion,
      recapDeletedAt: null,
    },
    select: {
      summary: true,
      summaryAt: true,
      createdById: true,
      createdBy: { select: { userId: true } },
    },
  });

  return Option.flatMap(Option.fromNullable(call), ({ summary, summaryAt, ...rest }) =>
    Option.map(Schema.decodeUnknownOption(CallSummarySchema)(summary), (decoded) => ({
      ...rest,
      summary: decoded,
      summaryAtMs: summaryAt?.getTime() ?? null,
    })),
  );
});

const liveCardIds = Effect.fn("circleChat.callTopics.liveCards")(function* (
  teamId: string,
  postIds: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  const cards = yield* db.conversationCard.findMany({
    where: { id: { in: Array.dedupe(postIds) }, teamId, post: { mergedIntoPostId: null } },
    select: { id: true },
  });

  return HashSet.fromIterable(Array.map(cards, ({ id }) => id));
});

interface TopicTarget {
  readonly plan: TopicPlan;
  readonly postId: string;
  readonly conversation: string;
  readonly fresh: boolean;
}

const topicTargets = Effect.fn("circleChat.callTopics.targets")(function* (
  requestKey: string,
  plans: ReadonlyArray<TopicPlan>,
) {
  const db = yield* PrismaService;

  const unmatched = Array.filter(plans, ({ match }) => Option.isNone(match));
  const machineIds = Array.map(unmatched, ({ index }) =>
    machinePostId(requestKey, topicKey(index)),
  );
  const existing = yield* db.teamMessageBoardPost.findMany({
    where: { id: { in: machineIds } },
    select: { id: true },
  });
  const created = HashSet.fromIterable(Array.map(existing, ({ id }) => id));

  return Array.map(plans, (plan): TopicTarget => {
    const postId = Option.getOrElse(plan.match, () =>
      machinePostId(requestKey, topicKey(plan.index)),
    );
    const fresh = Option.isNone(plan.match) && !HashSet.has(created, postId);

    return {
      plan,
      postId,
      conversation: fresh ? newConversationRef(topicKey(plan.index)) : postId,
      fresh,
    };
  });
});

export const structureCallTopics = Effect.fn("circleChat.callTopics.structure")(function* (
  payload: CallTopicsPayload,
) {
  const db = yield* PrismaService;
  const zero = yield* ServerZero;
  const search = yield* DormantCardSearch;

  const { teamId, callId, transcriptVersion } = payload;
  const opened = yield* openCircle(teamId);

  if (Either.isLeft(opened)) return { topics: 0, created: 0 };

  const call = yield* loadSummarizedCall(payload);

  if (Option.isNone(call) || !Array.isNonEmptyReadonlyArray(call.value.summary.topics)) {
    return { topics: 0, created: 0 };
  }

  const { summary, createdById, createdBy } = call.value;
  const requestKey = `structure-call-topics-${callId}-${transcriptVersion}`;
  const hits = yield* search.search({
    teamId,
    queries: topicQueries(summary),
    limit: CALL_TOPIC_SEARCH_LIMIT,
  });
  const liveIds = yield* liveCardIds(
    teamId,
    Array.map(hits, ({ postId }) => postId),
  );
  const targets = yield* topicTargets(
    requestKey,
    planTopics({ summary, transcriptVersion, hits, liveIds }),
  );
  const now = yield* Clock.currentTimeMillis;
  const ctx = {
    memberId: createdById,
    userId: createdBy.userId,
    orgId: opened.right.organizationId,
  };
  const newConversations = Array.filterMap(targets, ({ plan, postId, fresh }) =>
    Option.liftPredicate(
      { key: topicKey(plan.index), postId, titleText: normalizeVoiceTitle(plan.title) },
      () => fresh,
    ),
  );

  yield* ensureAgentActor.pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(newConversations)));

  yield* zero.runMutator(circleChatSystemMutators.attachCallTopics, {
    args: {
      teamId,
      callId,
      newConversations,
      topics: Array.map(targets, ({ plan, conversation }) => ({
        index: plan.index,
        conversation,
        eventId: createUlid(now),
      })),
    },
    ctx,
  });

  const created = yield* db.teamMessageBoardPost.findMany({
    where: { id: { in: Array.map(newConversations, ({ postId }) => postId) }, teamId },
    select: { id: true },
  });
  const createdPostIds = Array.map(created, ({ id }) => id);

  yield* captureConversationsStartedBy({
    circle: opened.right,
    ctx,
    postIds: createdPostIds,
    pass: "call_topics",
    messageCount: 0,
  });
  yield* Effect.forEach(
    Array.flatMap(targets, ({ plan, postId }) =>
      Array.map(plan.agreements, (agreement) => ({ postId, agreement })),
    ),
    ({ postId, agreement }) =>
      scheduleConversationStatusEvent({
        teamId,
        postId,
        event: { _tag: "CallAgreedItem", callId, ...agreement },
        atMs: call.value.summaryAtMs ?? now,
      }),
    { discard: true },
  );

  return { topics: targets.length, created: createdPostIds.length };
});
