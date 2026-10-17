import type { MemoryExtractionCounters } from "#memory/conversationExtraction";
import type { MemoryBackfillCursor, MemoryBackfillPhase } from "#memory/scheduling";
import { scopeKey } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService } from "@reintersect/effect/services";
import { Array, Clock, Effect, Match, Option, pipe, Schema } from "effect";
import { extractConversationMemoriesOnce, NOTHING_EXTRACTED } from "#memory/conversationExtraction";
import { MemoryScheduling } from "#memory/scheduling";

export const BACKFILL_CONVERSATION_PAGE = 25;
const BACKFILL_DECISION_PAGE = 100;
export const BACKFILL_POST_PAGE = 50;
const BACKFILL_CONCURRENCY = 2;

const MemoryBackfillCursorSchema = Schema.Struct({
  at: Schema.String,
  id: Schema.String,
});

const MemoryBackfillProgressSchema = Schema.Struct({
  added: Schema.Number,
  conversations: Schema.Number,
  decisions: Schema.Number,
  droppedInvalid: Schema.Number,
  failed: Schema.Number,
  posts: Schema.Number,
  skippedDuplicate: Schema.Number,
  startedAtMs: Schema.Number,
  superseded: Schema.Number,
});

export const MemoryBackfillPayloadSchema = Schema.Struct({
  cursor: Schema.NullOr(MemoryBackfillCursorSchema),
  includePosts: Schema.Boolean,
  organizationId: Schema.String,
  phase: Schema.Literal("decisions", "conversations", "posts"),
  progress: MemoryBackfillProgressSchema,
  runId: Schema.String,
});

export type MemoryBackfillPayload = typeof MemoryBackfillPayloadSchema.Type;

type MemoryBackfillProgressState = typeof MemoryBackfillProgressSchema.Type;

interface PhaseState {
  readonly cursor: MemoryBackfillCursor | null;
  readonly phaseComplete: boolean;
  readonly progress: MemoryBackfillProgressState;
}

const createdAfter = (cursor: MemoryBackfillCursor | null) =>
  cursor === null
    ? {}
    : {
        OR: [
          { createdAt: { gt: new Date(cursor.at) } },
          { createdAt: new Date(cursor.at), id: { gt: cursor.id } },
        ],
      };

const lastMessagedAfter = (cursor: MemoryBackfillCursor | null) =>
  cursor === null
    ? {}
    : {
        OR: [
          { lastMessageAt: { gt: new Date(cursor.at) } },
          { lastMessageAt: new Date(cursor.at), id: { gt: cursor.id } },
        ],
      };

const cursorFrom = (rows: ReadonlyArray<{ readonly at: Date; readonly id: string }>) =>
  pipe(
    Array.last(rows),
    Option.map(({ at, id }): MemoryBackfillCursor => ({ at: at.toISOString(), id })),
    Option.getOrNull,
  );

const decisionsStep = Effect.fn("memory.backfill.decisions")(function* (
  payload: MemoryBackfillPayload,
) {
  const db = yield* PrismaService;
  const memoryScheduling = yield* MemoryScheduling;

  const posts = yield* db.teamMessageBoardPost.findMany({
    where: {
      team: { orgId: payload.organizationId },
      currentDecisionId: { not: null },
      ...createdAfter(payload.cursor),
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: BACKFILL_DECISION_PAGE,
    select: { id: true, createdAt: true, currentDecisionId: true },
  });
  const mirrors = pipe(
    posts,
    Array.filterMap((post) =>
      Option.map(Option.fromNullable(post.currentDecisionId), (decisionId) => ({
        decisionId,
        postId: post.id,
      })),
    ),
  );

  yield* Effect.forEach(mirrors, (mirror) => memoryScheduling.scheduleDecisionMirror(mirror), {
    concurrency: 1,
    discard: true,
  });

  return {
    cursor: cursorFrom(posts.map(({ createdAt, id }) => ({ at: createdAt, id }))),
    phaseComplete: posts.length < BACKFILL_DECISION_PAGE,
    progress: { ...payload.progress, decisions: payload.progress.decisions + mirrors.length },
  } satisfies PhaseState;
});

interface ConversationAttempt {
  readonly counters: MemoryExtractionCounters;
  readonly eventsRemain: boolean;
  readonly failed: boolean;
}

const UNSTARTED_CONVERSATION: ConversationAttempt = {
  counters: NOTHING_EXTRACTED.counters,
  eventsRemain: true,
  failed: false,
};

const SKIPPED_CONVERSATION: ConversationAttempt = {
  counters: NOTHING_EXTRACTED.counters,
  eventsRemain: false,
  failed: true,
};

const addCounters = (
  left: MemoryExtractionCounters,
  right: MemoryExtractionCounters,
): MemoryExtractionCounters => ({
  added: left.added + right.added,
  blockedByForget: left.blockedByForget + right.blockedByForget,
  droppedInvalid: left.droppedInvalid + right.droppedInvalid,
  droppedSecret: left.droppedSecret + right.droppedSecret,
  skippedDuplicate: left.skippedDuplicate + right.skippedDuplicate,
  superseded: left.superseded + right.superseded,
});

const extractConversation = (conversationId: string) =>
  Effect.iterate(UNSTARTED_CONVERSATION, {
    while: ({ eventsRemain }) => eventsRemain,
    body: (attempt) =>
      extractConversationMemoriesOnce({ conversationId, routing: "openrouter" }).pipe(
        Effect.map(
          ({ counters, eventsRemain }): ConversationAttempt => ({
            counters: addCounters(attempt.counters, counters),
            eventsRemain,
            failed: false,
          }),
        ),
      ),
  }).pipe(
    Effect.catchAll((error) =>
      Effect.logWarning("The agent memory backfill skipped a conversation", {
        conversationId,
        errorTag: error._tag,
      }).pipe(Effect.as(SKIPPED_CONVERSATION)),
    ),
  );

const conversationsStep = Effect.fn("memory.backfill.conversations")(function* (
  payload: MemoryBackfillPayload,
) {
  const db = yield* PrismaService;

  const conversations = yield* db.memberAgentConversation.findMany({
    where: {
      organizationId: payload.organizationId,
      deletedAt: null,
      parentId: null,
      AND: [
        {
          OR: [
            { state: { is: { messageCount: { gt: 1 } } } },
            { state: { is: null }, legacyMessageCount: { gt: 1 } },
          ],
        },
      ],
      ...lastMessagedAfter(payload.cursor),
    },
    orderBy: [{ lastMessageAt: "asc" }, { id: "asc" }],
    take: BACKFILL_CONVERSATION_PAGE,
    select: { id: true, lastMessageAt: true },
  });
  const attempts = yield* Effect.forEach(conversations, ({ id }) => extractConversation(id), {
    concurrency: BACKFILL_CONCURRENCY,
  });
  const failures = Array.filter(attempts, ({ failed }) => failed).length;
  const progress = Array.reduce(
    attempts,
    {
      ...payload.progress,
      conversations: payload.progress.conversations + attempts.length - failures,
      failed: payload.progress.failed + failures,
    },
    (accumulated, { counters }) => ({
      ...accumulated,
      added: accumulated.added + counters.added,
      droppedInvalid: accumulated.droppedInvalid + counters.droppedInvalid,
      skippedDuplicate: accumulated.skippedDuplicate + counters.skippedDuplicate,
      superseded: accumulated.superseded + counters.superseded,
    }),
  );

  return {
    cursor: cursorFrom(conversations.map(({ id, lastMessageAt }) => ({ at: lastMessageAt, id }))),
    phaseComplete: conversations.length < BACKFILL_CONVERSATION_PAGE,
    progress,
  } satisfies PhaseState;
});

const postsStep = Effect.fn("memory.backfill.posts")(function* (payload: MemoryBackfillPayload) {
  const db = yield* PrismaService;
  const memoryScheduling = yield* MemoryScheduling;

  const posts = yield* db.teamMessageBoardPost.findMany({
    where: {
      team: { orgId: payload.organizationId },
      ...createdAfter(payload.cursor),
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: BACKFILL_POST_PAGE,
    select: { id: true, createdAt: true },
  });

  yield* Effect.forEach(
    posts,
    ({ id }) => memoryScheduling.schedulePostExtraction({ postId: id }),
    {
      concurrency: 1,
      discard: true,
    },
  );

  return {
    cursor: cursorFrom(posts.map(({ createdAt, id }) => ({ at: createdAt, id }))),
    phaseComplete: posts.length < BACKFILL_POST_PAGE,
    progress: { ...payload.progress, posts: payload.progress.posts + posts.length },
  } satisfies PhaseState;
});

const runPhase = (payload: MemoryBackfillPayload) =>
  Match.value(payload.phase).pipe(
    Match.when("decisions", () => decisionsStep(payload)),
    Match.when("conversations", () => conversationsStep(payload)),
    Match.when("posts", () => postsStep(payload)),
    Match.exhaustive,
  );

const nextPhase = (payload: MemoryBackfillPayload) => {
  if (payload.phase === "posts") return Option.none<MemoryBackfillPhase>();
  if (payload.phase === "decisions") return Option.some<MemoryBackfillPhase>("conversations");

  return payload.includePosts
    ? Option.some<MemoryBackfillPhase>("posts")
    : Option.none<MemoryBackfillPhase>();
};

interface CompleteBackfillOptions {
  readonly payload: MemoryBackfillPayload;
  readonly progress: MemoryBackfillProgressState;
}

const completeBackfill = Effect.fn("memory.backfill.complete")(function* ({
  payload,
  progress,
}: CompleteBackfillOptions) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;
  const memoryScheduling = yield* MemoryScheduling;

  yield* memoryScheduling.scheduleProfileRefresh({
    organizationId: payload.organizationId,
    scopeKey: scopeKey({ kind: "workspace", organizationId: payload.organizationId }),
  });

  const owner = yield* db.member
    .findFirst({
      where: { organizationId: payload.organizationId, role: "owner", deactivated: false },
      orderBy: { createdAt: "asc" },
      select: { id: true, userId: true },
    })
    .pipe(Effect.map(Option.fromNullable));
  const finishedAt = yield* Clock.currentTimeMillis;

  yield* Option.match(owner, {
    onNone: () => Effect.void,
    onSome: ({ id, userId }) =>
      analytics
        .forSubject({ memberId: id, orgId: payload.organizationId, userId })
        .capture("agent_memory_backfill_completed", {
          $insert_id: `memory-backfill-${payload.runId}`,
          added: progress.added,
          backfill_run_id: payload.runId,
          conversations_processed: progress.conversations,
          decisions_mirrored: progress.decisions,
          dropped_invalid: progress.droppedInvalid,
          dry_run: false,
          duration_ms: finishedAt - progress.startedAtMs,
          failed: progress.failed,
          include_posts: payload.includePosts,
          posts_processed: progress.posts,
          skipped_duplicate: progress.skippedDuplicate,
          superseded: progress.superseded,
          target_workspace_id: payload.organizationId,
        }),
  });
});

export const runMemoryBackfill = Effect.fn("memory.backfill.run")(function* (
  payload: MemoryBackfillPayload,
) {
  const memoryScheduling = yield* MemoryScheduling;

  const state = yield* runPhase(payload);
  const continuation = {
    includePosts: payload.includePosts,
    organizationId: payload.organizationId,
    progress: state.progress,
    runId: payload.runId,
  };

  if (!state.phaseComplete)
    return yield* memoryScheduling.scheduleBackfill({
      ...continuation,
      cursor: state.cursor,
      phase: payload.phase,
    });

  return yield* Option.match(nextPhase(payload), {
    onNone: () => completeBackfill({ payload, progress: state.progress }),
    onSome: (phase) => memoryScheduling.scheduleBackfill({ ...continuation, cursor: null, phase }),
  });
});
