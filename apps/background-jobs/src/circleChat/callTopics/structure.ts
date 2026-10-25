import type { TitledCard, TopicPlan } from "#circleChat/callTopics/match";
import type { CallTopicsPayload } from "#circleChat/callTopics/schema";
import { CallSummarySchema } from "@reintersect/calls";
import { newConversationRef } from "@reintersect/chat-structuring/contract";
import { PrismaService } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { circleChatSystemMutators } from "@reintersect/zero/mutations";
import { ServerZero } from "@reintersect/zero/server";
import { Array, Clock, Duration, Effect, Either, HashSet, Option, Schema, String } from "effect";
import { normalizeVoiceTitle } from "#chatImport/titleVoiceCheck";
import { ensureAgentActor } from "#circleAgent/actor";
import { recordCallExternalWaits } from "#circleChat/callTopics/externalWaits";
import { CALL_TOPIC_SEARCH_LIMIT, planTopics, topicQueries } from "#circleChat/callTopics/match";
import { captureConversationsStartedBy } from "#circleChat/conversationStarted";
import { DormantCardSearch } from "#circleChat/load/retrieval";
import { machinePostId } from "#circleChat/place/apply";
import { openCircle } from "#circleChat/place/circle";
import { scheduleConversationStatusEvent } from "#circleChat/status/schedule";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import { SearchSyncScheduler } from "#services/searchSync";

export const topicKey = (index: number) => `topic-${index}`;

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
      postId: true,
      createdAt: true,
      streamEntry: { select: { createdAt: true } },
      createdById: true,
      createdBy: { select: { userId: true } },
    },
  });

  return Option.flatMap(
    Option.fromNullable(call),
    ({ summary, summaryAt, createdAt, streamEntry, ...rest }) =>
      Option.map(Schema.decodeUnknownOption(CallSummarySchema)(summary), (decoded) => ({
        ...rest,
        summary: decoded,
        summaryAtMs: summaryAt?.getTime() ?? null,
        streamCreatedAt: streamEntry?.createdAt ?? createdAt,
      })),
  );
});

interface MeetingConversationOptions {
  readonly postId: string;
  readonly streamCreatedAt: Date;
}

const meetingConversation = Effect.fn("circleChat.callTopics.meetingConversation")(function* ({
  postId,
  streamCreatedAt,
}: MeetingConversationOptions) {
  const db = yield* PrismaService;

  const earlier = yield* db.teamMessageBoardPostComment.findFirst({
    where: { ...PUBLISHED_COMMENT, postId, createdAt: { lt: streamCreatedAt } },
    select: { id: true },
  });

  return Option.liftPredicate(postId, () => earlier === null);
});

export const liveCardIds = Effect.fn("circleChat.callTopics.liveCards")(function* (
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

export const TOPIC_TITLE_MATCH_WINDOW = Duration.days(30);

export const titledCards = Effect.fn("circleChat.callTopics.titledCards")(function* (
  teamId: string,
  titles: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  const titleTexts = Array.dedupe(
    Array.filter(Array.map(titles, normalizeVoiceTitle), String.isNonEmpty),
  );

  if (!Array.isNonEmptyReadonlyArray(titleTexts)) return Array.empty<TitledCard>();

  const since = new Date(
    (yield* Clock.currentTimeMillis) - Duration.toMillis(TOPIC_TITLE_MATCH_WINDOW),
  );

  return yield* db.conversationCard.findMany({
    where: {
      teamId,
      OR: Array.map(titleTexts, (title) => ({
        titleText: { equals: title, mode: "insensitive" as const },
      })),
      AND: [{ OR: [{ lastMessageAt: { gte: since } }, { createdAt: { gte: since } }] }],
      post: { mergedIntoPostId: null },
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { id: true, titleText: true },
  });
});

interface TopicTarget {
  readonly plan: TopicPlan;
  readonly postId: string;
  readonly conversation: string;
  readonly fresh: boolean;
}

export const topicTargets = Effect.fn("circleChat.callTopics.targets")(function* (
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
  const searchSync = yield* SearchSyncScheduler;

  const { teamId, callId, transcriptVersion } = payload;
  const opened = yield* openCircle(teamId);

  if (Either.isLeft(opened)) return { topics: 0, created: 0 };

  const call = yield* loadSummarizedCall(payload);

  if (Option.isNone(call)) return { topics: 0, created: 0 };

  const { summary, createdById, createdBy } = call.value;
  const callPostId = Option.fromNullable(call.value.postId);
  const requestKey = `structure-call-topics-${callId}-${transcriptVersion}`;
  const hits = Array.isNonEmptyReadonlyArray(summary.topics)
    ? yield* search.search({
        teamId,
        queries: topicQueries(summary),
        limit: CALL_TOPIC_SEARCH_LIMIT,
      })
    : [];
  const liveIds = yield* liveCardIds(teamId, [
    ...Array.map(hits, ({ postId }) => postId),
    ...Option.toArray(callPostId),
  ]);
  const titled = yield* titledCards(
    teamId,
    Array.map(summary.topics, ({ title }) => title),
  );
  const ownPostId = Option.filter(callPostId, (postId) => HashSet.has(liveIds, postId));
  const meetingPostId = yield* Effect.transposeMapOption(ownPostId, (postId) =>
    meetingConversation({ postId, streamCreatedAt: call.value.streamCreatedAt }),
  ).pipe(Effect.map(Option.flatten));
  const headline = normalizeVoiceTitle(summary.headline);
  const ownConversation = Option.map(
    Option.filter(ownPostId, () => String.isNonEmpty(headline)),
    (postId) => ({ postId, titleText: headline }),
  );
  const targets = yield* topicTargets(
    requestKey,
    planTopics({ summary, transcriptVersion, hits, liveIds, titled, ownPostId: meetingPostId }),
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

  yield* zero
    .runMutator(circleChatSystemMutators.attachCallTopics, {
      args: {
        teamId,
        callId,
        newConversations,
        topics: Array.map(targets, ({ plan, conversation }) => ({
          index: plan.index,
          conversation,
          eventId: createUlid(now),
        })),
        ownConversation: Option.getOrUndefined(ownConversation),
      },
      ctx,
    })
    .pipe(
      Effect.when(() => Array.isNonEmptyReadonlyArray(targets) || Option.isSome(ownConversation)),
    );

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
    [...createdPostIds, ...Option.toArray(Option.map(ownConversation, ({ postId }) => postId))],
    searchSync.schedulePostSync,
    { discard: true },
  );
  yield* recordCallExternalWaits({
    callId,
    teamId,
    transcriptVersion,
    summary,
    landings: Array.map(targets, ({ plan, postId }) => ({ index: plan.index, postId })),
    asks: "all",
  }).pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(targets)));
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
