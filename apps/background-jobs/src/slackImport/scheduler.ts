import type {
  ScheduleImportedPostSummaryOptions,
  ScheduleSlackArchiveIndexOptions,
  ScheduleSlackCreateCirclesOptions,
  ScheduleSlackDmPairOptions,
  ScheduleSlackExtrasOptions,
  ScheduleSlackFilesOptions,
  ScheduleSlackFinalizeOptions,
  ScheduleSlackFoldOptions,
  ScheduleSlackMaterializeDmsOptions,
  ScheduleSlackMessagesOptions,
  ScheduleSlackProbeOptions,
  ScheduleSlackPromotionOptions,
  ScheduleSlackProposalOptions,
} from "#slackImport/types";
import { createHash } from "node:crypto";
import { Array, Clock, Duration, Effect, Layer, Option, Order } from "effect";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { SLACK_IMPORT_JOB_ATTEMPTS, SLACK_IMPORT_JOB_BACKOFF } from "#slackImport/constants";
import { SlackImportScheduling } from "#slackImport/scheduling";

const IMPORTED_POST_SUMMARY_ATTEMPTS = 3;

const IMPORTED_POST_SUMMARY_BACKOFF = { type: "exponential", delay: 5000, jitter: 0.2 } as const;

const TOP_COMMENTERS_DELAY_MS = 60_000;

const MESSAGES_WAIT_KEY_BUCKET = Duration.minutes(1);

const promotionKey = ({
  importId,
  teamId,
  afterCreatedAt,
  afterId,
  restartKey,
}: ScheduleSlackPromotionOptions) => {
  const chainKey = Option.match(Option.fromNullable(restartKey), {
    onNone: () => `${importId}-${teamId}`,
    onSome: (restart) => `${importId}-${teamId}-${restart}`,
  });

  return Option.match(
    Option.all([Option.fromNullable(afterCreatedAt), Option.fromNullable(afterId)]),
    {
      onNone: () => chainKey,
      onSome: ([createdAt, id]) => `${chainKey}-${createdAt}-${id}`,
    },
  );
};

const conversationsKey = (postIds: ReadonlyArray<string>) =>
  createHash("sha256")
    .update(Array.join(Array.sort(postIds, Order.string), ","))
    .digest("hex")
    .slice(0, 32);

const continuationKey = (base: string, continuation: number | undefined) =>
  Option.match(Option.fromNullable(continuation), {
    onNone: () => base,
    onSome: (step) => `${base}-cont-${step}`,
  });

const restartableKey = (base: string, restartKey: string | undefined) =>
  Option.match(Option.fromNullable(restartKey), {
    onNone: () => base,
    onSome: (restart) => `${base}-${restart}`,
  });

const archiveIndexKey = ({
  importId,
  afterCreatedAt,
  afterId,
  restartKey,
}: ScheduleSlackArchiveIndexOptions) =>
  Option.match(Option.all([Option.fromNullable(afterCreatedAt), Option.fromNullable(afterId)]), {
    onNone: () => restartableKey(importId, restartKey),
    onSome: ([createdAt, id]) => `${restartableKey(importId, restartKey)}-${createdAt}-${id}`,
  });

const delayOption = (delayMs: number | undefined) =>
  Option.match(Option.fromNullable(delayMs), {
    onNone: () => ({}),
    onSome: (delay) => ({ delay }),
  });

export const SlackImportSchedulerLive = Layer.effect(
  SlackImportScheduling,
  Effect.gen(function* () {
    const schedule = yield* BackgroundJobs;

    return {
      proposal: Effect.fn("slackImport.scheduleProposal")(function* ({
        importId,
        request,
      }: ScheduleSlackProposalOptions) {
        yield* schedule("slack-import-propose-circles", {
          payload: { importId, request },
          idempotencyKey: `${importId}-${request}`,
          attempts: SLACK_IMPORT_JOB_ATTEMPTS,
          backoff: SLACK_IMPORT_JOB_BACKOFF,
        });
      }),
      extras: Effect.fn("slackImport.scheduleExtras")(function* (
        importId: string,
        options?: ScheduleSlackExtrasOptions,
      ) {
        yield* schedule("slack-import-extras", {
          payload: { importId },
          idempotencyKey: restartableKey(
            continuationKey(importId, options?.continuation),
            options?.restartKey,
          ),
          attempts: SLACK_IMPORT_JOB_ATTEMPTS,
          backoff: SLACK_IMPORT_JOB_BACKOFF,
          ...delayOption(options?.delayMs),
        });
      }),
      messages: Effect.fn("slackImport.scheduleMessages")(function* (
        partId: string,
        options?: ScheduleSlackMessagesOptions,
      ) {
        const now = yield* Clock.currentTimeMillis;

        const delay = Option.fromNullable(options?.delayMs);
        const waitBucket = Math.floor(now / Duration.toMillis(MESSAGES_WAIT_KEY_BUCKET));

        yield* schedule("slack-import-messages", {
          payload: { partId },
          idempotencyKey: restartableKey(
            Option.match(delay, {
              onNone: () => partId,
              onSome: () => `${partId}-wait-${waitBucket}`,
            }),
            options?.restartKey,
          ),
          attempts: SLACK_IMPORT_JOB_ATTEMPTS,
          backoff: SLACK_IMPORT_JOB_BACKOFF,
          ...Option.match(delay, {
            onNone: () => ({}),
            onSome: (delayMs) => ({ delay: delayMs }),
          }),
        });
      }),
      files: Effect.fn("slackImport.scheduleFiles")(function* ({
        importId,
        seq,
        delayMs,
      }: ScheduleSlackFilesOptions) {
        yield* schedule("slack-import-files", {
          payload: { importId, seq },
          idempotencyKey: `${importId}-${seq}`,
          delay: delayMs,
          attempts: SLACK_IMPORT_JOB_ATTEMPTS,
          backoff: SLACK_IMPORT_JOB_BACKOFF,
        });
      }),
      promote: Effect.fn("slackImport.schedulePromotion")(function* (
        options: ScheduleSlackPromotionOptions,
      ) {
        yield* schedule("promote-slack-threads", {
          payload: options,
          idempotencyKey: promotionKey(options),
          attempts: SLACK_IMPORT_JOB_ATTEMPTS,
          backoff: SLACK_IMPORT_JOB_BACKOFF,
        });
      }),
      fold: Effect.fn("slackImport.scheduleFold")(function* ({
        importId,
        channelId,
      }: ScheduleSlackFoldOptions) {
        yield* schedule("slack-import-fold", {
          payload: { importId, channelId },
          idempotencyKey: `${importId}-fold-${channelId}`,
          attempts: SLACK_IMPORT_JOB_ATTEMPTS,
          backoff: SLACK_IMPORT_JOB_BACKOFF,
        });
      }),
      finalize: Effect.fn("slackImport.scheduleFinalize")(function* ({
        importId,
        reason,
        restartKey,
      }: ScheduleSlackFinalizeOptions) {
        yield* schedule("slack-import-finalize", {
          payload: { importId, reason },
          idempotencyKey: Option.match(Option.fromNullable(restartKey), {
            onNone: () => `${importId}-${reason}`,
            onSome: (key) => `${importId}-${reason}-${key}`,
          }),
          attempts: SLACK_IMPORT_JOB_ATTEMPTS,
          backoff: SLACK_IMPORT_JOB_BACKOFF,
        });
      }),
      indexConversations: Effect.fn("slackImport.scheduleConversationIndexing")(function* (
        postIds: ReadonlyArray<string>,
      ) {
        yield* schedule("index-slack-import-conversations", {
          payload: { postIds },
          idempotencyKey: conversationsKey(postIds),
          attempts: SLACK_IMPORT_JOB_ATTEMPTS,
          backoff: SLACK_IMPORT_JOB_BACKOFF,
        });
      }),
      summarizePost: Effect.fn("slackImport.scheduleImportedPostSummary")(function* ({
        postId,
        userId,
      }: ScheduleImportedPostSummaryOptions) {
        yield* schedule("summarize-imported-post", {
          payload: { postId, userId },
          idempotencyKey: postId,
          attempts: IMPORTED_POST_SUMMARY_ATTEMPTS,
          backoff: IMPORTED_POST_SUMMARY_BACKOFF,
        });
      }),
      recomputeTopCommenters: Effect.fn("slackImport.scheduleTopCommenters")(function* (
        postId: string,
      ) {
        yield* schedule("recompute-top-commenters", {
          payload: { postId },
          delay: TOP_COMMENTERS_DELAY_MS,
          deduplication: {
            id: `top-commenters:${postId}`,
            ttl: Math.floor(TOP_COMMENTERS_DELAY_MS * 0.9),
            extend: true,
            replace: true,
          },
        });
      }),
      avatars: Effect.fn("slackImport.scheduleAvatars")(function* (importId: string) {
        yield* schedule("slack-import-avatars", {
          payload: { importId },
          idempotencyKey: importId,
          attempts: SLACK_IMPORT_JOB_ATTEMPTS,
          backoff: SLACK_IMPORT_JOB_BACKOFF,
        });
      }),
      materializeDms: Effect.fn("slackImport.scheduleMaterializeDms")(function* ({
        importId,
        slackUserId,
      }: ScheduleSlackMaterializeDmsOptions) {
        yield* schedule("slack-import-materialize-dms", {
          payload: { importId, ...(slackUserId ? { slackUserId } : {}) },
          idempotencyKey: Option.match(Option.fromNullable(slackUserId), {
            onNone: () => `${importId}-all`,
            onSome: (user) => `${importId}-${user}`,
          }),
          attempts: SLACK_IMPORT_JOB_ATTEMPTS,
          backoff: SLACK_IMPORT_JOB_BACKOFF,
        });
      }),
      scopeEmoji: Effect.fn("slackImport.scheduleEmojiScoping")(function* (importId: string) {
        yield* schedule("slack-import-scope-emoji", {
          payload: { importId },
          idempotencyKey: importId,
          attempts: SLACK_IMPORT_JOB_ATTEMPTS,
          backoff: SLACK_IMPORT_JOB_BACKOFF,
        });
      }),
      indexArchive: Effect.fn("slackImport.scheduleArchiveIndexing")(function* (
        options: ScheduleSlackArchiveIndexOptions,
      ) {
        yield* schedule("index-slack-archive", {
          payload: options,
          idempotencyKey: archiveIndexKey(options),
          attempts: SLACK_IMPORT_JOB_ATTEMPTS,
          backoff: SLACK_IMPORT_JOB_BACKOFF,
        });
      }),
      probe: Effect.fn("slackImport.scheduleActivityProbe")(function* ({
        importId,
        continuation,
        delayMs,
      }: ScheduleSlackProbeOptions) {
        yield* schedule("slack-import-probe-activity", {
          payload: { importId },
          idempotencyKey: continuationKey(`${importId}-probe`, continuation),
          attempts: SLACK_IMPORT_JOB_ATTEMPTS,
          backoff: SLACK_IMPORT_JOB_BACKOFF,
          ...delayOption(delayMs),
        });
      }),
      createCircles: Effect.fn("slackImport.scheduleCreateCircles")(function* ({
        importId,
        restartKey,
      }: ScheduleSlackCreateCirclesOptions) {
        yield* schedule("slack-import-create-circles", {
          payload: { importId },
          idempotencyKey: restartableKey(`${importId}-circles`, restartKey),
          attempts: SLACK_IMPORT_JOB_ATTEMPTS,
          backoff: SLACK_IMPORT_JOB_BACKOFF,
        });
      }),
      materializeDmPair: Effect.fn("slackImport.scheduleDmPair")(function* ({
        importId,
        fromSlackUserId,
        toSlackUserId,
        restartKey,
      }: ScheduleSlackDmPairOptions) {
        yield* schedule("slack-import-materialize-dm-pair", {
          payload: { importId, fromSlackUserId, toSlackUserId },
          idempotencyKey: restartableKey(
            `${importId}-dm-${fromSlackUserId}-${toSlackUserId}`,
            restartKey,
          ),
          attempts: SLACK_IMPORT_JOB_ATTEMPTS,
          backoff: SLACK_IMPORT_JOB_BACKOFF,
        });
      }),
    };
  }),
);
