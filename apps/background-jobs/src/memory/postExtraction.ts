import type { MemoryExtractionOutcome } from "#memory/conversationExtraction";
import type { MemoryPost } from "#memory/postSource";
import type { MemoryModelRoute } from "#memory/types";
import { AgentMemory, EXTRACTION_PROMPT_VERSION } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { Array, Clock, Effect, Option } from "effect";
import { withDiscordContentPrivacy } from "#ai/discordPrivacy";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import { NOTHING_EXTRACTED } from "#memory/conversationExtraction";
import { withMemoryExtractionLock } from "#memory/extractionLock";
import { logMemoryOff, memoryEnabled } from "#memory/flag";
import { scheduleMemoryFollowup } from "#memory/followups";
import { memoryOwner } from "#memory/memoryOwner";
import { loadPostMemoryWindow } from "#memory/postMemoryWindow";
import { buildPostMemorySource, POST_SELECT } from "#memory/postSource";
import { runMemoryExtraction } from "#memory/runExtraction";
import { MemoryScheduling } from "#memory/scheduling";

const IMMEDIATE_RESCHEDULE_MS = 0;

const eventsAfter = Effect.fn("memory.extractPostWindow.eventsAfter")(function* (options: {
  readonly cutoff?: Date;
  readonly postId: string;
  readonly sortPath: string;
}) {
  const db = yield* PrismaService;

  return yield* db.teamMessageBoardPostEvent
    .findFirst({
      where: {
        rootPostId: options.postId,
        kind: "reply",
        sortPath: { gt: options.sortPath },
        reply: {
          ...PUBLISHED_COMMENT,
          ...(options.cutoff === undefined ? {} : { createdAt: { lte: options.cutoff } }),
        },
      },
      orderBy: [{ sortPath: "asc" }, { id: "asc" }],
      select: { id: true },
    })
    .pipe(Effect.map(Option.fromNullable), Effect.map(Option.isSome));
});

const memoryEligible = (post: MemoryPost) =>
  post.appStreamId === null || post.promotedAt !== null || post.engagedAt !== null;

interface ExtractPostWindowOptions {
  readonly post: MemoryPost;
  readonly cutoff?: Date;
  readonly attachmentsWaited?: boolean;
  readonly route?: MemoryModelRoute;
}

const extractPostWindow = Effect.fn("memory.extractPostWindow")(function* ({
  post,
  cutoff,
  attachmentsWaited,
  route,
}: ExtractPostWindowOptions) {
  const agentMemory = yield* AgentMemory;
  const memoryScheduling = yield* MemoryScheduling;

  const now = new Date(yield* Clock.currentTimeMillis);
  const window = yield* loadPostMemoryWindow(post.id, cutoff);

  if (window.unchanged || (!window.includePost && Array.isEmptyReadonlyArray(window.events)))
    return NOTHING_EXTRACTED;

  const built = yield* buildPostMemorySource({
    currentDate: now.toISOString().slice(0, 10),
    events: window.events,
    includePost: window.includePost,
    post,
  });

  if (cutoff !== undefined && !attachmentsWaited && built.attachmentsPending) {
    return { ...NOTHING_EXTRACTED, eventsRemain: true, pending: "attachments_pending" as const };
  }
  const eventsRemain = yield* eventsAfter({
    cutoff,
    postId: post.id,
    sortPath: built.advanceTo.sortPath,
  });

  const advanceCursor = agentMemory.cursors.advancePost({
    expectedSortPath: window.expectedSortPath,
    extractedAt: cutoff ?? now,
    next: {
      eventId: built.advanceTo.eventId,
      extractionVersion: EXTRACTION_PROMPT_VERSION,
      sortPath: built.advanceTo.sortPath,
      windowHash: window.windowHash,
    },
    postId: post.id,
  });

  if (Array.isEmptyReadonlyArray(built.source.newMessages)) {
    if (cutoff === undefined) return NOTHING_EXTRACTED;

    yield* advanceCursor;

    return { ...NOTHING_EXTRACTED, eventsRemain };
  }

  const extracted = yield* runMemoryExtraction({
    advanceCursor,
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
    route,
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
      memoryScheduling
        .scheduleMemoryClarification({
          candidateMemberIds,
          newHolderMemberId,
          postId: post.id,
          question,
          role,
          roleSlug,
        })
        .pipe(scheduleMemoryFollowup),
    { concurrency: 1, discard: true },
  );
  yield* memoryScheduling
    .schedulePostExtraction({ delayMs: IMMEDIATE_RESCHEDULE_MS, postId: post.id })
    .pipe(Effect.when(() => cutoff === undefined && windowRemains));
  yield* memoryScheduling.scheduleDerivedPostLinks({ postId: post.id }).pipe(
    scheduleMemoryFollowup,
    Effect.when(() => !windowRemains),
  );

  return { counters: extracted, eventsRemain: windowRemains };
});

export interface ExtractPostMemoriesOptions {
  readonly postId: string;
  readonly cutoff?: Date;
  readonly attachmentsWaited?: boolean;
  readonly route?: MemoryModelRoute;
}

export const extractPostMemoriesOnce = Effect.fn("memory.postExtraction.once")(function* ({
  postId,
  cutoff,
  attachmentsWaited,
  route,
}: ExtractPostMemoriesOptions) {
  const db = yield* PrismaService;
  const memoryScheduling = yield* MemoryScheduling;

  const found = yield* db.teamMessageBoardPost
    .findUnique({ where: { id: postId }, select: POST_SELECT })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(found)) return { ...NOTHING_EXTRACTED, skipped: "source_removed" };

  const post = found.value;

  if (!memoryEligible(post)) {
    yield* Effect.logInfo("Skipped memory extraction for an unengaged app conversation", {
      appStreamId: post.appStreamId,
      postId,
    });

    return { ...NOTHING_EXTRACTED, skipped: "unengaged_app_conversation" };
  }

  const enabled = yield* memoryEnabled({
    organizationId: post.team.orgId,
    userId: Option.getOrUndefined(Option.map(memoryOwner(post), ({ userId }) => userId)),
  });

  if (!enabled) {
    yield* logMemoryOff({ job: "extract-post-memories", organizationId: post.team.orgId });

    return { ...NOTHING_EXTRACTED, skipped: "feature_disabled" };
  }

  return yield* withMemoryExtractionLock({
    key: `agent-memory::extract::post::${postId}`,
    onBusy:
      cutoff === undefined
        ? memoryScheduling.schedulePostExtraction({ postId }).pipe(Effect.as(NOTHING_EXTRACTED))
        : Effect.succeed<MemoryExtractionOutcome>({
            ...NOTHING_EXTRACTED,
            eventsRemain: true,
            pending: "lock_busy",
          }),
    run: extractPostWindow({ post, cutoff, attachmentsWaited, route }).pipe(
      withDiscordContentPrivacy([postId]),
    ),
  }).pipe(
    Effect.catchTag("MemoryCursorConflictError", (error) =>
      Effect.logInfo("Another run already advanced the post memory cursor", {
        message: error.message,
        postId,
      }).pipe(
        Effect.as(
          cutoff === undefined
            ? NOTHING_EXTRACTED
            : {
                ...NOTHING_EXTRACTED,
                eventsRemain: true,
                pending: "cursor_conflict" as const,
              },
        ),
      ),
    ),
  );
});
