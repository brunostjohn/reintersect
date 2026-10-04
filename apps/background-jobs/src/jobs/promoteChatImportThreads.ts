import type { ChatImportRow } from "#chatImport/types";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Clock, Effect, Option, Schema } from "effect";
import { queueChatImportMemory } from "#chatImport/memoryTrack";
import { loadPromotionCandidates, promoteThreadOrSkip } from "#chatImport/promotion";
import { importAnalyticsSession, loadActiveImport } from "#chatImport/runState";
import { ChatImportScheduling } from "#chatImport/scheduling";
import { createJob } from "#lib/jobs/index";

interface PromotedPost {
  readonly postId: string;
  readonly memberReplied: boolean;
}

interface ScheduleFollowUpsOptions {
  readonly chatImport: ChatImportRow;
  readonly promoted: ReadonlyArray<PromotedPost>;
}

const scheduleFollowUps = Effect.fn("chatImport.schedulePromotionFollowUps")(function* ({
  chatImport,
  promoted,
}: ScheduleFollowUpsOptions) {
  const db = yield* PrismaService;
  const scheduling = yield* ChatImportScheduling;

  const postIds = Array.map(promoted, ({ postId }) => postId);
  const importer = yield* Option.match(Option.fromNullable(chatImport.createdByMemberId), {
    onNone: () => Effect.succeed(null),
    onSome: (id) => db.member.findUnique({ where: { id }, select: { userId: true } }),
  });

  yield* Effect.when(scheduling.indexConversations(postIds), () => postIds.length > 0);
  yield* Effect.forEach(Option.toArray(Option.fromNullable(importer)), ({ userId }) =>
    Effect.forEach(postIds, (postId) => scheduling.summarizePost({ postId, userId })),
  );
  yield* Effect.forEach(
    Array.filter(promoted, ({ memberReplied }) => memberReplied),
    ({ postId }) => scheduling.recomputeTopCommenters(postId),
  );
});

const PromotedCounts = Schema.Array(
  Schema.Struct({ threads: Schema.Number, replies: Schema.Number }),
);

interface CountPromotedConversationsOptions {
  readonly importId: string;
  readonly foldChannelIds: ReadonlyArray<string>;
}

const countPromotedConversations = Effect.fn("chatImport.countPromotedConversations")(function* ({
  importId,
  foldChannelIds,
}: CountPromotedConversationsOptions) {
  const db = yield* PrismaService;

  const rows = yield* db.$queryRaw(Prisma.sql`
    SELECT
      (count(*) FILTER (
        WHERE "kind" = 'threadParent'
          OR ("kind" = 'message' AND "chainThreadId" = "sourceMessageId")
      ))::int AS threads,
      (count(*) FILTER (
        WHERE "kind" IN ('threadReply', 'broadcast')
          OR ("kind" = 'message' AND "chainThreadId" <> "sourceMessageId")
      ))::int AS replies
    FROM "ChatArchiveMessage"
    WHERE "importId" = ${importId}
      AND "promotedAt" IS NOT NULL
      AND NOT ("sourceChannelId" = ANY(${[...foldChannelIds]}::text[]))
  `);
  const counts = yield* Schema.decodeUnknown(PromotedCounts)(rows).pipe(Effect.orDie);

  return Option.getOrElse(Array.head(counts), () => ({ threads: 0, replies: 0 }));
});

interface CompleteCirclePromotionOptions {
  readonly chatImport: ChatImportRow;
  readonly teamId: string;
}

const completeCirclePromotion = Effect.fn("chatImport.completeCirclePromotion")(function* ({
  chatImport,
  teamId,
}: CompleteCirclePromotionOptions) {
  const db = yield* PrismaService;
  const scheduling = yield* ChatImportScheduling;

  const importId = chatImport.id;
  const foldChannels = yield* db.chatImportChannel.findMany({
    where: {
      importId,
      decision: "fold",
      foldSkipReason: null,
      group: { teamId, confirmed: true },
    },
    select: { sourceChannelId: true },
  });
  const foldedChannels = yield* db.chatArchiveMessage.findMany({
    where: {
      importId,
      sourceChannelId: { in: Array.map(foldChannels, ({ sourceChannelId }) => sourceChannelId) },
      promotedAt: { not: null },
    },
    distinct: ["sourceChannelId"],
    select: { sourceChannelId: true },
  });
  const foldsPending = foldChannels.length - foldedChannels.length;

  yield* Effect.annotateCurrentSpan({ "slack_import.folds_pending": foldsPending });

  if (foldsPending > 0) return;

  const now = new Date(yield* Clock.currentTimeMillis);
  const completed = yield* db.chatImportGroup.updateMany({
    where: { importId, teamId, confirmed: true, promotionCompletedAt: null },
    data: { promotionCompletedAt: now },
  });
  const promotable = {
    importId,
    confirmed: true,
    teamId: { not: null },
    team: { chatArchiveMessages: { some: { importId } } },
  };
  const remaining = yield* db.chatImportGroup.count({
    where: { ...promotable, promotionCompletedAt: null },
  });

  yield* Effect.annotateCurrentSpan({
    "slack_import.id": importId,
    "slack_import.circle_completed": completed.count > 0,
    "slack_import.circles_remaining": remaining,
  });

  if (completed.count === 0 || remaining > 0) return;

  yield* queueChatImportMemory(chatImport);

  const circles = yield* db.chatImportGroup.findMany({
    where: promotable,
    distinct: ["teamId"],
    select: { teamId: true },
  });
  const folds = yield* db.chatImportChannel.findMany({
    where: { importId, decision: "fold", foldSkipReason: null },
    select: { sourceChannelId: true },
  });
  const { threads, replies } = yield* countPromotedConversations({
    importId,
    foldChannelIds: Array.map(folds, ({ sourceChannelId }) => sourceChannelId),
  });

  yield* db.chatImport.update({
    where: { id: importId },
    data: { conversationsPromoted: threads },
  });

  const session = yield* importAnalyticsSession(chatImport);

  yield* Option.match(session, {
    onNone: () => Effect.void,
    onSome: (analytics) =>
      analytics.capture("import_threads_promoted", {
        import_id: importId,
        provider: chatImport.provider,
        circles: circles.length,
        threads,
        replies,
        $insert_id: `slack-import-threads-promoted-${importId}`,
      }),
  });
  yield* scheduling.finalize({ importId, reason: "completed", restartKey: "promoted" });
});

const PromoteChatImportThreadsPayload = Schema.Struct({
  importId: Schema.String,
  teamId: Schema.String,
  afterCreatedAt: Schema.optional(Schema.String),
  afterId: Schema.optional(Schema.String),
  restartKey: Schema.optional(Schema.String),
});

export const PromoteChatImportThreads = createJob({
  id: "promote-chat-import-threads",
  payload: PromoteChatImportThreadsPayload,
  concurrency: 2,
  run: Effect.fn("PromoteChatImportThreadsJob.run")(function* ({
    importId,
    teamId,
    afterCreatedAt,
    afterId,
    restartKey,
  }) {
    const scheduling = yield* ChatImportScheduling;

    yield* Effect.annotateCurrentSpan({ "slack_import.id": importId, teamId });
    const active = yield* loadActiveImport(importId);

    if (Option.isNone(active)) return;

    const after = Option.all({
      afterCreatedAt: Option.fromNullable(afterCreatedAt),
      afterId: Option.fromNullable(afterId),
    });
    const { threads, nextCursor } = yield* loadPromotionCandidates({ importId, teamId, after });
    const promoted = yield* Effect.forEach(threads, (thread) =>
      promoteThreadOrSkip({ importId, teamId, thread }),
    ).pipe(Effect.map(Array.getSomes));

    yield* Effect.annotateCurrentSpan({
      "slack_import.threads_considered": threads.length,
      "slack_import.threads_promoted": promoted.length,
    });
    yield* scheduleFollowUps({ chatImport: active.value, promoted });
    yield* Option.match(nextCursor, {
      onSome: (cursor) => scheduling.promote({ importId, teamId, restartKey, ...cursor }),
      onNone: () => completeCirclePromotion({ chatImport: active.value, teamId }),
    });
  }),
  onFinalFailure: ({ importId, teamId, afterId }: typeof PromoteChatImportThreadsPayload.Type) =>
    Effect.logWarning("Chat import thread promotion stopped; the stall sweep restarts the chain", {
      importId,
      teamId,
      afterId,
    }),
});
