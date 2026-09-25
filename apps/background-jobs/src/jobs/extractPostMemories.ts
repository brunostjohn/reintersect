import type { MemoryPost } from "#memory/postSource";
import { AgentMemory, EXTRACTION_PROMPT_VERSION } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { RedisClientService } from "@reintersect/effect/services";
import { Array, Clock, Duration, Effect, Option, Schema } from "effect";
import { createJob, LONG_RUNNING_JOB_STALL_OPTIONS } from "#lib/jobs/index";
import { logMemoryOff, memoryEnabled } from "#memory/flag";
import { memoryOwner } from "#memory/memoryOwner";
import { buildPostMemorySource, loadPostMemoryWindow, POST_SELECT } from "#memory/postSource";
import { runMemoryExtraction } from "#memory/runExtraction";
import { MemoryScheduling } from "#memory/scheduling";

const MUTEX_WAIT = Duration.seconds(20);
const IMMEDIATE_RESCHEDULE_MS = 0;

const eventsAfter = Effect.fn("memory.extractPostWindow.eventsAfter")(function* (options: {
  readonly postId: string;
  readonly sortPath: string;
}) {
  const db = yield* PrismaService;

  return yield* db.teamMessageBoardPostEvent
    .findFirst({
      where: { rootPostId: options.postId, kind: "reply", sortPath: { gt: options.sortPath } },
      orderBy: [{ sortPath: "asc" }, { id: "asc" }],
      select: { id: true },
    })
    .pipe(Effect.map(Option.fromNullable), Effect.map(Option.isSome));
});

const memoryEligible = (post: MemoryPost) =>
  post.appStreamId === null || post.promotedAt !== null || post.engagedAt !== null;

const extractPostWindow = Effect.fn("memory.extractPostWindow")(function* (post: MemoryPost) {
  const agentMemory = yield* AgentMemory;
  const memoryScheduling = yield* MemoryScheduling;

  const now = new Date(yield* Clock.currentTimeMillis);
  const window = yield* loadPostMemoryWindow(post.id);

  if (window.unchanged) return;

  const built = yield* buildPostMemorySource({
    currentDate: now.toISOString().slice(0, 10),
    events: window.events,
    includePost: window.includePost,
    post,
  });

  if (Array.isEmptyReadonlyArray(built.source.newMessages)) return;

  const eventsRemain = yield* eventsAfter({
    postId: post.id,
    sortPath: built.advanceTo.sortPath,
  });

  const extracted = yield* runMemoryExtraction({
    advanceCursor: agentMemory.cursors.advancePost({
      expectedSortPath: window.expectedSortPath,
      extractedAt: now,
      next: {
        eventId: built.advanceTo.eventId,
        extractionVersion: EXTRACTION_PROMPT_VERSION,
        sortPath: built.advanceTo.sortPath,
        windowHash: window.windowHash,
      },
      postId: post.id,
    }),
    analytics: {
      codingConversation: false,
      insertId: `memory-extracted-post-${post.id}-${built.advanceTo.sortPath}`,
      postId: post.id,
      sourceKind: "post",
      toolEvidenceChars: 0,
      toolEvidenceParts: 0,
      trigger: "post",
      windowTruncated: built.truncated,
    },
    now,
    organizationId: post.team.orgId,
    owner: Option.map(memoryOwner(post), ({ memberId, userId }) => ({
      memberId,
      orgId: post.team.orgId,
      userId,
    })),
    source: built.source,
  });

  const windowRemains = built.truncated || eventsRemain;

  yield* Effect.forEach(
    extracted.clarifications,
    ({ candidateMemberIds, newHolderMemberId, question, role, roleSlug }) =>
      memoryScheduling.scheduleMemoryClarification({
        candidateMemberIds,
        newHolderMemberId,
        postId: post.id,
        question,
        role,
        roleSlug,
      }),
    { concurrency: 1, discard: true },
  );
  yield* memoryScheduling
    .schedulePostExtraction({ delayMs: IMMEDIATE_RESCHEDULE_MS, postId: post.id })
    .pipe(Effect.when(() => windowRemains));
  yield* memoryScheduling
    .scheduleDerivedPostLinks({ postId: post.id })
    .pipe(Effect.when(() => !windowRemains));
});

export const ExtractPostMemories = createJob({
  id: "extract-post-memories",
  ...LONG_RUNNING_JOB_STALL_OPTIONS,
  payload: Schema.Struct({ postId: Schema.String }),
  concurrency: 2,
  run: Effect.fn("jobs.extractPostMemories")(function* ({ postId }) {
    const db = yield* PrismaService;
    const redis = yield* RedisClientService;
    const memoryScheduling = yield* MemoryScheduling;

    const found = yield* db.teamMessageBoardPost
      .findUnique({ where: { id: postId }, select: POST_SELECT })
      .pipe(Effect.map(Option.fromNullable));

    if (Option.isNone(found)) return;

    const post = found.value;

    if (!memoryEligible(post)) {
      return yield* Effect.logInfo("Skipped memory extraction for an unengaged app conversation", {
        appStreamId: post.appStreamId,
        postId,
      });
    }

    const enabled = yield* memoryEnabled({
      organizationId: post.team.orgId,
      userId: Option.getOrUndefined(Option.map(memoryOwner(post), ({ userId }) => userId)),
    });

    if (!enabled) {
      return yield* logMemoryOff({
        job: "extract-post-memories",
        organizationId: post.team.orgId,
      });
    }

    const mutex = redis.synchronizedMutex(`agent-memory::extract::post::${postId}`);

    yield* Effect.scoped(
      Effect.gen(function* () {
        const locked = yield* mutex.awaitLock.pipe(
          Effect.timeout(MUTEX_WAIT),
          Effect.as(true),
          Effect.catchTag("TimeoutException", () => Effect.succeed(false)),
        );

        if (!locked) {
          yield* memoryScheduling.schedulePostExtraction({ postId });

          return;
        }

        yield* extractPostWindow(post);
      }),
    ).pipe(
      Effect.catchTag("MemoryCursorConflictError", (error) =>
        Effect.logInfo("Another run already advanced the post memory cursor", {
          message: error.message,
          postId,
        }),
      ),
    );
  }),
});
