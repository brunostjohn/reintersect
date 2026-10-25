import type { TopicAgreement } from "#circleChat/callTopics/match";
import type { VoiceMemoTopicsPayload } from "#voiceMemos/schema";
import { PrismaService } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { VoiceMemoSummarySchema } from "@reintersect/voice";
import { circleChatSystemMutators } from "@reintersect/zero/mutations";
import { ServerZero } from "@reintersect/zero/server";
import { Array, Clock, Effect, Either, Option, Schema } from "effect";
import { normalizeVoiceTitle } from "#chatImport/titleVoiceCheck";
import { ensureAgentActor } from "#circleAgent/actor";
import { CALL_TOPIC_SEARCH_LIMIT } from "#circleChat/callTopics/match";
import { memoTopicQueries, planMemoTopics } from "#circleChat/callTopics/memoMatch";
import { liveCardIds, titledCards, topicKey, topicTargets } from "#circleChat/callTopics/structure";
import { captureConversationsStartedBy } from "#circleChat/conversationStarted";
import { DormantCardSearch } from "#circleChat/load/retrieval";
import { openCircle } from "#circleChat/place/circle";
import { scheduleConversationStatusEvent } from "#circleChat/status/schedule";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { SearchSyncScheduler } from "#services/searchSync";
import { recordMemoExternals } from "#voiceMemos/externals";
import {
  VOICE_MEMO_FILING_WAIT_MS,
  VOICE_MEMO_FILING_WAITS_MAX,
  VOICE_MEMO_TOPICS_JOB_OPTIONS,
  voiceMemoTopicsKey,
} from "#voiceMemos/schema";
import { MEMO_SEGMENT_SELECT, MEMO_SPEAKER_SELECT } from "#voiceMemos/speakers";

const loadTranscribedMemo = Effect.fn("circleChat.memoTopics.loadMemo")(function* ({
  teamId,
  memoId,
  transcriptRevision,
}: VoiceMemoTopicsPayload) {
  const db = yield* PrismaService;

  const memo = yield* db.voiceMemo.findFirst({
    where: { id: memoId, teamId, transcriptRevision, status: "ready", commentId: { not: null } },
    select: {
      organizationId: true,
      senderMemberId: true,
      summary: true,
      createdAt: true,
      transcribedAt: true,
      sender: { select: { userId: true } },
      comment: { select: { postId: true, filing: true } },
      speakers: { orderBy: { index: "asc" }, select: MEMO_SPEAKER_SELECT },
      segments: { orderBy: { seq: "asc" }, select: MEMO_SEGMENT_SELECT },
    },
  });

  return Option.flatMap(Option.fromNullable(memo), ({ summary, ...rest }) =>
    Option.map(Schema.decodeUnknownOption(VoiceMemoSummarySchema)(summary), (decoded) => ({
      ...rest,
      summary: decoded,
    })),
  );
});

interface AgreementTarget {
  readonly postId: string;
  readonly agreement: TopicAgreement;
}

export const structureVoiceMemoTopics = Effect.fn("circleChat.memoTopics.structure")(function* (
  payload: VoiceMemoTopicsPayload,
) {
  const db = yield* PrismaService;
  const zero = yield* ServerZero;
  const search = yield* DormantCardSearch;
  const schedule = yield* BackgroundJobs;
  const searchSync = yield* SearchSyncScheduler;

  const { teamId, memoId, transcriptRevision, filingWaits = 0 } = payload;
  const opened = yield* openCircle(teamId);

  if (Either.isLeft(opened)) return { topics: 0, created: 0 };

  const loaded = yield* loadTranscribedMemo(payload);

  if (Option.isNone(loaded)) return { topics: 0, created: 0 };

  const memo = loaded.value;
  const awaitingFiling = memo.comment?.filing === "pending";

  if (awaitingFiling && filingWaits < VOICE_MEMO_FILING_WAITS_MAX) {
    const next = { ...payload, filingWaits: filingWaits + 1 };

    yield* schedule("structure-voice-memo-topics", {
      payload: next,
      idempotencyKey: voiceMemoTopicsKey(next),
      delay: VOICE_MEMO_FILING_WAIT_MS,
      ...VOICE_MEMO_TOPICS_JOB_OPTIONS,
    });

    return { topics: 0, created: 0 };
  }

  yield* Effect.logWarning("A voice memo was never filed, so all its topics fan out", {
    memoId,
    filingWaits,
  }).pipe(Effect.when(() => awaitingFiling));

  const filedPostId = Option.fromNullable(memo.comment?.postId);
  const now = yield* Clock.currentTimeMillis;
  const atMs = memo.transcribedAt?.getTime() ?? now;

  yield* recordMemoExternals({
    memoId,
    organizationId: memo.organizationId,
    teamId,
    postId: filedPostId,
    senderMemberId: memo.senderMemberId,
    sentAt: memo.createdAt,
    summary: memo.summary,
    speakers: memo.speakers,
    segments: memo.segments,
  });

  const hits = Array.isNonEmptyReadonlyArray(memo.summary.topics)
    ? yield* search.search({
        teamId,
        queries: memoTopicQueries(memo.summary),
        limit: CALL_TOPIC_SEARCH_LIMIT,
      })
    : [];
  const liveIds = yield* liveCardIds(
    teamId,
    Array.map(hits, ({ postId }) => postId),
  );
  const titled = yield* titledCards(
    teamId,
    Array.map(memo.summary.topics, ({ title }) => title),
  );
  const plan = planMemoTopics({
    summary: memo.summary,
    transcriptRevision,
    hits,
    liveIds,
    titled,
    filedPostId,
  });
  const requestKey = `structure-voice-memo-topics-${memoId}-${transcriptRevision}`;

  yield* Effect.annotateCurrentSpan({
    "voice_memo.filing_waits": filingWaits,
    "voice_memo.main_topic": Option.match(plan.main, {
      onNone: () => "unfiled",
      onSome: ({ matched }) => (matched ? "matched" : "lead"),
    }),
  });
  yield* Effect.logInfo(
    "A voice memo's conversation matched none of its topics, so the lead topic stays",
    {
      memoId,
    },
  ).pipe(Effect.when(() => Option.exists(plan.main, ({ matched }) => !matched)));

  const targets = yield* topicTargets(requestKey, plan.fanOut);
  const ctx = {
    memberId: memo.senderMemberId,
    userId: memo.sender.userId,
    orgId: opened.right.organizationId,
  };
  const newConversations = Array.filterMap(targets, ({ plan: topic, postId, fresh }) =>
    Option.liftPredicate(
      { key: topicKey(topic.index), postId, titleText: normalizeVoiceTitle(topic.title) },
      () => fresh,
    ),
  );

  yield* ensureAgentActor.pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(newConversations)));

  yield* zero
    .runMutator(circleChatSystemMutators.attachVoiceMemoTopics, {
      args: {
        teamId,
        memoId,
        newConversations,
        topics: Array.map(targets, ({ plan: topic, conversation }) => ({
          index: topic.index,
          conversation,
          eventId: createUlid(now),
        })),
      },
      ctx,
    })
    .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(targets)));

  const created = yield* db.teamMessageBoardPost.findMany({
    where: { id: { in: Array.map(newConversations, ({ postId }) => postId) }, teamId },
    select: { id: true },
  });
  const createdPostIds = Array.map(created, ({ id }) => id);
  const agreementTargets: ReadonlyArray<AgreementTarget> = [
    ...Array.flatMap(targets, ({ plan: topic, postId }) =>
      Array.map(topic.agreements, (agreement) => ({ postId, agreement })),
    ),
    ...Option.match(filedPostId, {
      onNone: () => [],
      onSome: (postId) => Array.map(plan.ownAgreements, (agreement) => ({ postId, agreement })),
    }),
  ];

  yield* captureConversationsStartedBy({
    circle: opened.right,
    ctx,
    postIds: createdPostIds,
    pass: "voice_memo_topics",
    messageCount: 0,
  });
  yield* Effect.forEach(createdPostIds, searchSync.schedulePostSync, { discard: true });
  yield* Effect.forEach(
    agreementTargets,
    ({ postId, agreement }) =>
      scheduleConversationStatusEvent({
        teamId,
        postId,
        event: { _tag: "MemoAgreedItem", memoId, ...agreement },
        atMs,
      }),
    { discard: true },
  );

  return { topics: targets.length, created: createdPostIds.length };
});
