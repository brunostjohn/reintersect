import type { SlackImportRow } from "#slackImport/types";
import { PrismaService } from "@reintersect/database";
import { Array, Clock, Effect, Option, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { queueSlackImportMemory } from "#slackImport/memoryTrack";
import { loadPromotionCandidates, promoteThreadOrSkip } from "#slackImport/promotion";
import { importAnalyticsSession, loadActiveImport } from "#slackImport/runState";
import { SlackImportScheduling } from "#slackImport/scheduling";

interface PromotedPost {
  readonly postId: string;
  readonly memberReplied: boolean;
}

interface ScheduleFollowUpsOptions {
  readonly slackImport: SlackImportRow;
  readonly promoted: ReadonlyArray<PromotedPost>;
}

const scheduleFollowUps = Effect.fn("slackImport.schedulePromotionFollowUps")(function* ({
  slackImport,
  promoted,
}: ScheduleFollowUpsOptions) {
  const db = yield* PrismaService;
  const scheduling = yield* SlackImportScheduling;

  const postIds = Array.map(promoted, ({ postId }) => postId);
  const importer = yield* Option.match(Option.fromNullable(slackImport.createdByMemberId), {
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

interface CompleteCirclePromotionOptions {
  readonly slackImport: SlackImportRow;
  readonly teamId: string;
}

const completeCirclePromotion = Effect.fn("slackImport.completeCirclePromotion")(function* ({
  slackImport,
  teamId,
}: CompleteCirclePromotionOptions) {
  const db = yield* PrismaService;
  const scheduling = yield* SlackImportScheduling;

  const importId = slackImport.id;
  const foldChannels = yield* db.slackImportChannel.findMany({
    where: {
      importId,
      decision: "fold",
      foldSkipReason: null,
      group: { teamId, confirmed: true },
    },
    select: { slackChannelId: true },
  });
  const foldedChannels = yield* db.slackArchiveMessage.findMany({
    where: {
      importId,
      slackChannelId: { in: Array.map(foldChannels, ({ slackChannelId }) => slackChannelId) },
      promotedAt: { not: null },
    },
    distinct: ["slackChannelId"],
    select: { slackChannelId: true },
  });
  const foldsPending = foldChannels.length - foldedChannels.length;

  yield* Effect.annotateCurrentSpan({ "slack_import.folds_pending": foldsPending });

  if (foldsPending > 0) return;

  const now = new Date(yield* Clock.currentTimeMillis);
  const completed = yield* db.slackImportGroup.updateMany({
    where: { importId, teamId, confirmed: true, promotionCompletedAt: null },
    data: { promotionCompletedAt: now },
  });
  const promotable = {
    importId,
    confirmed: true,
    teamId: { not: null },
    team: { slackArchiveMessages: { some: { importId } } },
  };
  const remaining = yield* db.slackImportGroup.count({
    where: { ...promotable, promotionCompletedAt: null },
  });

  yield* Effect.annotateCurrentSpan({
    "slack_import.id": importId,
    "slack_import.circle_completed": completed.count > 0,
    "slack_import.circles_remaining": remaining,
  });

  if (completed.count === 0 || remaining > 0) return;

  yield* queueSlackImportMemory(slackImport);

  const circles = yield* db.slackImportGroup.findMany({
    where: promotable,
    distinct: ["teamId"],
    select: { teamId: true },
  });
  const folds = yield* db.slackImportChannel.findMany({
    where: { importId, decision: "fold", foldSkipReason: null },
    select: { slackChannelId: true },
  });
  const promotedThread = {
    importId,
    promotedAt: { not: null },
    slackChannelId: { notIn: Array.map(folds, ({ slackChannelId }) => slackChannelId) },
  };
  const threads = yield* db.slackArchiveMessage.count({
    where: { ...promotedThread, kind: "threadParent" },
  });
  const replies = yield* db.slackArchiveMessage.count({
    where: { ...promotedThread, kind: { in: ["threadReply", "broadcast"] } },
  });

  yield* db.slackImport.update({
    where: { id: importId },
    data: { conversationsPromoted: threads },
  });

  const session = yield* importAnalyticsSession(slackImport);

  yield* Option.match(session, {
    onNone: () => Effect.void,
    onSome: (analytics) =>
      analytics.capture("slack_import_threads_promoted", {
        import_id: importId,
        circles: circles.length,
        threads,
        replies,
        $insert_id: `slack-import-threads-promoted-${importId}`,
      }),
  });
  yield* scheduling.finalize({ importId, reason: "completed", restartKey: "promoted" });
});

const PromoteSlackThreadsPayload = Schema.Struct({
  importId: Schema.String,
  teamId: Schema.String,
  afterCreatedAt: Schema.optional(Schema.String),
  afterId: Schema.optional(Schema.String),
  restartKey: Schema.optional(Schema.String),
});

export const PromoteSlackThreads = createJob({
  id: "promote-slack-threads",
  payload: PromoteSlackThreadsPayload,
  concurrency: 2,
  run: Effect.fn("PromoteSlackThreadsJob.run")(function* ({
    importId,
    teamId,
    afterCreatedAt,
    afterId,
    restartKey,
  }) {
    const scheduling = yield* SlackImportScheduling;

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
    yield* scheduleFollowUps({ slackImport: active.value, promoted });
    yield* Option.match(nextCursor, {
      onSome: (cursor) => scheduling.promote({ importId, teamId, restartKey, ...cursor }),
      onNone: () => completeCirclePromotion({ slackImport: active.value, teamId }),
    });
  }),
  onFinalFailure: ({ importId, teamId, afterId }: typeof PromoteSlackThreadsPayload.Type) =>
    Effect.logWarning("Slack thread promotion stopped; the stall sweep restarts the chain", {
      importId,
      teamId,
      afterId,
    }),
});
