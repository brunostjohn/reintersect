import type { MemoryExtractionOutcome } from "#memory/conversationExtraction";
import type { MemoryBackfillCursor, MemoryBackfillPhase } from "#memory/scheduling";
import { scopeKey } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService } from "@reintersect/effect/services";
import { Array, Clock, Duration, Effect, Match, Option, pipe, Schema } from "effect";
import { extractConversationMemoriesOnce, NOTHING_EXTRACTED } from "#memory/conversationExtraction";
import { MEMORY_BACKFILL_CONTINUATION_DELAY_MS, MemoryScheduling } from "#memory/scheduling";

export const BACKFILL_CONVERSATION_PAGE = 25;
const BACKFILL_DECISION_PAGE = 100;
const BACKFILL_POST_PAGE = 50;
const BACKFILL_MAX_CONVERSATIONS = 200;
const BACKFILL_MAX_POSTS = 300;
const BACKFILL_INPUT_TOKEN_BUDGET = 4_000_000;
const BACKFILL_MAX_RUNTIME = Duration.minutes(30);
const BACKFILL_CONCURRENCY = 2;

const BACKFILL_CHARS_PER_TOKEN = 4;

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
  tokensSpent: Schema.Number,
});

export type MemoryBackfillPayload = typeof MemoryBackfillPayloadSchema.Type;

type MemoryBackfillProgressState = typeof MemoryBackfillProgressSchema.Type;

interface PhaseState {
  readonly budgetExhausted: boolean;
  readonly cursor: MemoryBackfillCursor | null;
  readonly paging: boolean;
  readonly phaseComplete: boolean;
  readonly progress: MemoryBackfillProgressState;
  readonly tokensSpent: number;
}

interface PhaseStepOptions {
  readonly payload: MemoryBackfillPayload;
  readonly state: PhaseState;
}

const createdBefore = (cursor: MemoryBackfillCursor | null) =>
  cursor === null
    ? {}
    : {
        OR: [
          { createdAt: { lt: new Date(cursor.at) } },
          { createdAt: new Date(cursor.at), id: { lt: cursor.id } },
        ],
      };

const lastMessagedBefore = (cursor: MemoryBackfillCursor | null) =>
  cursor === null
    ? {}
    : {
        OR: [
          { lastMessageAt: { lt: new Date(cursor.at) } },
          { lastMessageAt: new Date(cursor.at), id: { lt: cursor.id } },
        ],
      };

const cursorFrom = (rows: ReadonlyArray<{ readonly at: Date; readonly id: string }>) =>
  pipe(
    Array.last(rows),
    Option.map(({ at, id }): MemoryBackfillCursor => ({ at: at.toISOString(), id })),
    Option.getOrNull,
  );

const outOfTime = Effect.fn("memory.backfill.outOfTime")(function* (
  progress: MemoryBackfillProgressState,
) {
  const now = yield* Clock.currentTimeMillis;

  return now - progress.startedAtMs >= Duration.toMillis(BACKFILL_MAX_RUNTIME);
});

const decisionsStep = Effect.fn("memory.backfill.decisions")(function* ({
  payload,
  state,
}: PhaseStepOptions) {
  const db = yield* PrismaService;
  const memoryScheduling = yield* MemoryScheduling;

  const posts = yield* db.teamMessageBoardPost.findMany({
    where: {
      team: { orgId: payload.organizationId },
      currentDecisionId: { not: null },
      ...createdBefore(state.cursor),
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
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

  const phaseComplete = posts.length < BACKFILL_DECISION_PAGE;
  const stop = phaseComplete || (yield* outOfTime(state.progress));

  return {
    ...state,
    cursor: cursorFrom(posts.map(({ createdAt, id }) => ({ at: createdAt, id }))),
    paging: !stop,
    phaseComplete,
    progress: { ...state.progress, decisions: state.progress.decisions + mirrors.length },
  } satisfies PhaseState;
});

interface ConversationAttempt {
  readonly failed: boolean;
  readonly outcome: MemoryExtractionOutcome;
}

const SKIPPED_CONVERSATION: ConversationAttempt = { failed: true, outcome: NOTHING_EXTRACTED };

const extractConversation = (conversationId: string) =>
  extractConversationMemoriesOnce({ conversationId, routing: "openrouter" }).pipe(
    Effect.map((outcome): ConversationAttempt => ({ failed: false, outcome })),
    Effect.catchAll((error) =>
      Effect.logWarning("The agent memory backfill skipped a conversation", {
        conversationId,
        errorTag: error._tag,
      }).pipe(Effect.as(SKIPPED_CONVERSATION)),
    ),
  );

const conversationsStep = Effect.fn("memory.backfill.conversations")(function* ({
  payload,
  state,
}: PhaseStepOptions) {
  const db = yield* PrismaService;

  const conversations = yield* db.memberAgentConversation.findMany({
    where: {
      organizationId: payload.organizationId,
      deletedAt: null,
      messageCount: { gt: 1 },
      ...lastMessagedBefore(state.cursor),
    },
    orderBy: [{ lastMessageAt: "desc" }, { id: "desc" }],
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
      ...state.progress,
      conversations: state.progress.conversations + attempts.length - failures,
      failed: state.progress.failed + failures,
    },
    (accumulated, { outcome }) => ({
      ...accumulated,
      added: accumulated.added + outcome.counters.added,
      droppedInvalid: accumulated.droppedInvalid + outcome.counters.droppedInvalid,
      skippedDuplicate: accumulated.skippedDuplicate + outcome.counters.skippedDuplicate,
      superseded: accumulated.superseded + outcome.counters.superseded,
    }),
  );
  const tokensSpent = Array.reduce(
    attempts,
    state.tokensSpent,
    (total, { outcome }) => total + Math.ceil(outcome.windowChars / BACKFILL_CHARS_PER_TOKEN),
  );
  const budgetExhausted = tokensSpent >= BACKFILL_INPUT_TOKEN_BUDGET;
  const phaseComplete =
    conversations.length < BACKFILL_CONVERSATION_PAGE ||
    progress.conversations + progress.failed >= BACKFILL_MAX_CONVERSATIONS;
  const stop = budgetExhausted || phaseComplete || (yield* outOfTime(progress));

  return {
    budgetExhausted,
    cursor: cursorFrom(conversations.map(({ id, lastMessageAt }) => ({ at: lastMessageAt, id }))),
    paging: !stop,
    phaseComplete,
    progress,
    tokensSpent,
  } satisfies PhaseState;
});

const postsStep = Effect.fn("memory.backfill.posts")(function* ({
  payload,
  state,
}: PhaseStepOptions) {
  const db = yield* PrismaService;
  const memoryScheduling = yield* MemoryScheduling;

  const posts = yield* db.teamMessageBoardPost.findMany({
    where: {
      team: { orgId: payload.organizationId },
      ...createdBefore(state.cursor),
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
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

  const progress = { ...state.progress, posts: state.progress.posts + posts.length };
  const phaseComplete = posts.length < BACKFILL_POST_PAGE || progress.posts >= BACKFILL_MAX_POSTS;
  const stop = phaseComplete || (yield* outOfTime(progress));

  return {
    ...state,
    cursor: cursorFrom(posts.map(({ createdAt, id }) => ({ at: createdAt, id }))),
    paging: !stop,
    phaseComplete,
    progress,
  } satisfies PhaseState;
});

const runPhase = (options: PhaseStepOptions) =>
  Match.value(options.payload.phase).pipe(
    Match.when("decisions", () => decisionsStep(options)),
    Match.when("conversations", () => conversationsStep(options)),
    Match.when("posts", () => postsStep(options)),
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
  readonly state: PhaseState;
}

const completeBackfill = Effect.fn("memory.backfill.complete")(function* ({
  payload,
  state,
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
          added: state.progress.added,
          backfill_run_id: payload.runId,
          budget_exhausted: state.budgetExhausted,
          conversations_processed: state.progress.conversations,
          decisions_mirrored: state.progress.decisions,
          dropped_invalid: state.progress.droppedInvalid,
          dry_run: false,
          duration_ms: finishedAt - state.progress.startedAtMs,
          failed: state.progress.failed,
          include_posts: payload.includePosts,
          posts_processed: state.progress.posts,
          skipped_duplicate: state.progress.skippedDuplicate,
          superseded: state.progress.superseded,
          target_workspace_id: payload.organizationId,
        }),
  });
});

export const runMemoryBackfill = Effect.fn("memory.backfill.run")(function* (
  payload: MemoryBackfillPayload,
) {
  const memoryScheduling = yield* MemoryScheduling;

  const initial: PhaseState = {
    budgetExhausted: false,
    cursor: payload.cursor,
    paging: true,
    phaseComplete: false,
    progress: payload.progress,
    tokensSpent: payload.tokensSpent,
  };
  const state = yield* Effect.iterate(initial, {
    while: ({ paging }) => paging,
    body: (current) => runPhase({ payload, state: current }),
  });
  const continuation = {
    includePosts: payload.includePosts,
    organizationId: payload.organizationId,
    progress: state.progress,
    runId: payload.runId,
    tokensSpent: state.tokensSpent,
  };

  if (state.budgetExhausted) return yield* completeBackfill({ payload, state });

  if (!state.phaseComplete)
    return yield* memoryScheduling.scheduleBackfill({
      ...continuation,
      cursor: state.cursor,
      delayMs: MEMORY_BACKFILL_CONTINUATION_DELAY_MS,
      phase: payload.phase,
    });

  const next = nextPhase(payload);

  return yield* Option.match(next, {
    onNone: () => completeBackfill({ payload, state }),
    onSome: (phase) =>
      memoryScheduling.scheduleBackfill({
        ...continuation,
        cursor: null,
        delayMs: MEMORY_BACKFILL_CONTINUATION_DELAY_MS,
        phase,
      }),
  });
});
