import type {
  ScheduleDiscordCrawlChannelOptions,
  ScheduleDiscordHistoryOptions,
  ScheduleDiscordLeaveOptions,
} from "#chatImport/discord/crawl/types";
import type {
  ScheduleChatArchiveIndexOptions,
  ScheduleImportBindReferencesOptions,
  ScheduleImportCreateCirclesOptions,
  ScheduleImportExtrasOptions,
  ScheduleImportedPostSummaryOptions,
  ScheduleImportFilesOptions,
  ScheduleImportFinalizeOptions,
  ScheduleImportFoldOptions,
  ScheduleImportHistoryPromisesOptions,
  ScheduleImportMessagesOptions,
  ScheduleImportPromotionOptions,
  ScheduleImportProposalOptions,
  ScheduleImportStructureOptions,
  ScheduleMemberSuggestionsOptions,
  ScheduleReplyChainsOptions,
  ScheduleSlackDmPairOptions,
  ScheduleSlackMaterializeDmsOptions,
  ScheduleSlackProbeOptions,
} from "#chatImport/types";
import { createHash } from "node:crypto";
import { Array, Clock, Duration, Effect, Layer, Option, Order } from "effect";
import { CHAT_IMPORT_JOB_ATTEMPTS, CHAT_IMPORT_JOB_BACKOFF } from "#chatImport/constants";
import { ChatImportScheduling } from "#chatImport/scheduling";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { bindPostLinksJob, bindPostResourcesJob } from "#memory/postBindingJobs";

const IMPORTED_POST_SUMMARY_ATTEMPTS = 3;

const IMPORTED_POST_SUMMARY_BACKOFF = { type: "exponential", delay: 5000, jitter: 0.2 } as const;

const TOP_COMMENTERS_DELAY_MS = 60_000;

const MESSAGES_WAIT_KEY_BUCKET = Duration.minutes(1);

const REPLY_CHAINS_KEY_BUCKET = Duration.hours(1);

const REFERENCES_START_KEY_BUCKET = Duration.minutes(5);

const promotionKey = ({
  importId,
  teamId,
  afterCreatedAt,
  afterId,
  restartKey,
  phase,
  threadChannelId,
  threadId,
}: ScheduleImportPromotionOptions) => {
  const circleKey = Option.match(Option.fromNullable(restartKey), {
    onNone: () => `${importId}-${teamId}`,
    onSome: (restart) => `${importId}-${teamId}-${restart}`,
  });
  const chainKey = Option.match(Option.fromNullable(phase), {
    onNone: () => circleKey,
    onSome: (step) =>
      Array.join(
        [circleKey, step, ...Array.filterMap([threadChannelId, threadId], Option.fromNullable)],
        "-",
      ),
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
}: ScheduleChatArchiveIndexOptions) =>
  Option.match(Option.all([Option.fromNullable(afterCreatedAt), Option.fromNullable(afterId)]), {
    onNone: () => restartableKey(importId, restartKey),
    onSome: ([createdAt, id]) => `${restartableKey(importId, restartKey)}-${createdAt}-${id}`,
  });

const delayOption = (delayMs: number | undefined) =>
  Option.match(Option.fromNullable(delayMs), {
    onNone: () => ({}),
    onSome: (delay) => ({ delay }),
  });

const restartPayload = (restartKey: string | undefined) =>
  Option.match(Option.fromNullable(restartKey), {
    onNone: () => ({}),
    onSome: (restart) => ({ restartKey: restart }),
  });

const waitKey = (base: string, delayMs: number | undefined, bucket: number) =>
  Option.match(Option.fromNullable(delayMs), {
    onNone: () => base,
    onSome: () => `${base}-wait-${bucket}`,
  });

const crawlChannelKey = ({
  importId,
  channelId,
  phase,
  before,
  threadCursor,
}: ScheduleDiscordCrawlChannelOptions) =>
  `${importId}-${channelId}-${phase}-${before ?? threadCursor ?? "start"}`;

export const ChatImportSchedulerLive = Layer.effect(
  ChatImportScheduling,
  Effect.gen(function* () {
    const schedule = yield* BackgroundJobs;

    return {
      proposal: Effect.fn("chatImport.scheduleProposal")(function* ({
        importId,
        request,
      }: ScheduleImportProposalOptions) {
        yield* schedule("chat-import-propose-circles", {
          payload: { importId, request },
          idempotencyKey: `${importId}-${request}`,
          attempts: CHAT_IMPORT_JOB_ATTEMPTS,
          backoff: CHAT_IMPORT_JOB_BACKOFF,
        });
      }),
      extras: Effect.fn("chatImport.scheduleExtras")(function* (
        importId: string,
        options?: ScheduleImportExtrasOptions,
      ) {
        yield* schedule("chat-import-extras", {
          payload: { importId },
          idempotencyKey: restartableKey(
            continuationKey(importId, options?.continuation),
            options?.restartKey,
          ),
          attempts: CHAT_IMPORT_JOB_ATTEMPTS,
          backoff: CHAT_IMPORT_JOB_BACKOFF,
          ...delayOption(options?.delayMs),
        });
      }),
      messages: Effect.fn("chatImport.scheduleMessages")(function* (
        partId: string,
        options?: ScheduleImportMessagesOptions,
      ) {
        const now = yield* Clock.currentTimeMillis;

        const delay = Option.fromNullable(options?.delayMs);
        const waitBucket = Math.floor(now / Duration.toMillis(MESSAGES_WAIT_KEY_BUCKET));

        yield* schedule("chat-import-messages", {
          payload: { partId },
          idempotencyKey: restartableKey(
            Option.match(delay, {
              onNone: () => partId,
              onSome: () => `${partId}-wait-${waitBucket}`,
            }),
            options?.restartKey,
          ),
          attempts: CHAT_IMPORT_JOB_ATTEMPTS,
          backoff: CHAT_IMPORT_JOB_BACKOFF,
          ...Option.match(delay, {
            onNone: () => ({}),
            onSome: (delayMs) => ({ delay: delayMs }),
          }),
        });
      }),
      files: Effect.fn("chatImport.scheduleFiles")(function* ({
        importId,
        seq,
        delayMs,
      }: ScheduleImportFilesOptions) {
        yield* schedule("chat-import-files", {
          payload: { importId, seq },
          idempotencyKey: `${importId}-${seq}`,
          delay: delayMs,
          attempts: CHAT_IMPORT_JOB_ATTEMPTS,
          backoff: CHAT_IMPORT_JOB_BACKOFF,
        });
      }),
      promote: Effect.fn("chatImport.schedulePromotion")(function* (
        options: ScheduleImportPromotionOptions,
      ) {
        yield* schedule("promote-chat-import-threads", {
          payload: options,
          idempotencyKey: promotionKey(options),
          attempts: CHAT_IMPORT_JOB_ATTEMPTS,
          backoff: CHAT_IMPORT_JOB_BACKOFF,
        });
      }),
      fold: Effect.fn("chatImport.scheduleFold")(function* ({
        importId,
        channelId,
      }: ScheduleImportFoldOptions) {
        yield* schedule("chat-import-fold", {
          payload: { importId, channelId },
          idempotencyKey: `${importId}-fold-${channelId}`,
          attempts: CHAT_IMPORT_JOB_ATTEMPTS,
          backoff: CHAT_IMPORT_JOB_BACKOFF,
        });
      }),
      finalize: Effect.fn("chatImport.scheduleFinalize")(function* ({
        importId,
        reason,
        restartKey,
      }: ScheduleImportFinalizeOptions) {
        yield* schedule("chat-import-finalize", {
          payload: { importId, reason },
          idempotencyKey: Option.match(Option.fromNullable(restartKey), {
            onNone: () => `${importId}-${reason}`,
            onSome: (key) => `${importId}-${reason}-${key}`,
          }),
          attempts: CHAT_IMPORT_JOB_ATTEMPTS,
          backoff: CHAT_IMPORT_JOB_BACKOFF,
        });
      }),
      indexConversations: Effect.fn("chatImport.scheduleConversationIndexing")(function* (
        postIds: ReadonlyArray<string>,
      ) {
        yield* schedule("index-chat-import-conversations", {
          payload: { postIds },
          idempotencyKey: conversationsKey(postIds),
          attempts: CHAT_IMPORT_JOB_ATTEMPTS,
          backoff: CHAT_IMPORT_JOB_BACKOFF,
        });
      }),
      summarizePost: Effect.fn("chatImport.scheduleImportedPostSummary")(function* ({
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
      recomputeTopCommenters: Effect.fn("chatImport.scheduleTopCommenters")(function* (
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
      bindPost: Effect.fn("chatImport.schedulePostBindings")(function* (postId: string) {
        yield* schedule("bind-post-resources", bindPostResourcesJob(postId));
        yield* schedule("bind-post-links", bindPostLinksJob(postId));
      }),
      avatars: Effect.fn("chatImport.scheduleAvatars")(function* (importId: string) {
        yield* schedule("chat-import-avatars", {
          payload: { importId },
          idempotencyKey: importId,
          attempts: CHAT_IMPORT_JOB_ATTEMPTS,
          backoff: CHAT_IMPORT_JOB_BACKOFF,
        });
      }),
      materializeDms: Effect.fn("chatImport.scheduleMaterializeDms")(function* ({
        importId,
        sourceUserId,
      }: ScheduleSlackMaterializeDmsOptions) {
        yield* schedule("chat-import-materialize-dms", {
          payload: { importId, ...(sourceUserId ? { sourceUserId } : {}) },
          idempotencyKey: Option.match(Option.fromNullable(sourceUserId), {
            onNone: () => `${importId}-all`,
            onSome: (user) => `${importId}-${user}`,
          }),
          attempts: CHAT_IMPORT_JOB_ATTEMPTS,
          backoff: CHAT_IMPORT_JOB_BACKOFF,
        });
      }),
      scopeEmoji: Effect.fn("chatImport.scheduleEmojiScoping")(function* (importId: string) {
        yield* schedule("chat-import-scope-emoji", {
          payload: { importId },
          idempotencyKey: importId,
          attempts: CHAT_IMPORT_JOB_ATTEMPTS,
          backoff: CHAT_IMPORT_JOB_BACKOFF,
        });
      }),
      indexArchive: Effect.fn("chatImport.scheduleArchiveIndexing")(function* (
        options: ScheduleChatArchiveIndexOptions,
      ) {
        yield* schedule("index-chat-archive", {
          payload: options,
          idempotencyKey: archiveIndexKey(options),
          attempts: CHAT_IMPORT_JOB_ATTEMPTS,
          backoff: CHAT_IMPORT_JOB_BACKOFF,
        });
      }),
      probe: Effect.fn("chatImport.scheduleActivityProbe")(function* ({
        importId,
        continuation,
        delayMs,
      }: ScheduleSlackProbeOptions) {
        yield* schedule("chat-import-probe-activity", {
          payload: { importId },
          idempotencyKey: continuationKey(`${importId}-probe`, continuation),
          attempts: CHAT_IMPORT_JOB_ATTEMPTS,
          backoff: CHAT_IMPORT_JOB_BACKOFF,
          ...delayOption(delayMs),
        });
      }),
      createCircles: Effect.fn("chatImport.scheduleCreateCircles")(function* ({
        importId,
        restartKey,
      }: ScheduleImportCreateCirclesOptions) {
        yield* schedule("chat-import-create-circles", {
          payload: { importId },
          idempotencyKey: restartableKey(`${importId}-circles`, restartKey),
          attempts: CHAT_IMPORT_JOB_ATTEMPTS,
          backoff: CHAT_IMPORT_JOB_BACKOFF,
        });
      }),
      discordHistory: Effect.fn("chatImport.scheduleDiscordHistory")(function* ({
        importId,
        restartKey,
        delayMs,
      }: ScheduleDiscordHistoryOptions) {
        const now = yield* Clock.currentTimeMillis;

        const waitBucket = Math.floor(now / Duration.toMillis(MESSAGES_WAIT_KEY_BUCKET));

        yield* schedule("chat-import-discord-history", {
          payload: { importId, ...restartPayload(restartKey) },
          idempotencyKey: waitKey(
            restartableKey(`${importId}-history`, restartKey),
            delayMs,
            waitBucket,
          ),
          attempts: CHAT_IMPORT_JOB_ATTEMPTS,
          backoff: CHAT_IMPORT_JOB_BACKOFF,
          ...delayOption(delayMs),
        });
      }),
      discordCrawlChannel: Effect.fn("chatImport.scheduleDiscordCrawlChannel")(function* ({
        delayMs,
        ...cursor
      }: ScheduleDiscordCrawlChannelOptions) {
        const now = yield* Clock.currentTimeMillis;

        yield* schedule("chat-import-discord-crawl-channel", {
          payload: cursor,
          idempotencyKey: waitKey(
            restartableKey(crawlChannelKey(cursor), cursor.restartKey),
            delayMs,
            now,
          ),
          attempts: CHAT_IMPORT_JOB_ATTEMPTS,
          backoff: CHAT_IMPORT_JOB_BACKOFF,
          ...delayOption(delayMs),
        });
      }),
      discordLeave: Effect.fn("chatImport.scheduleDiscordLeave")(function* ({
        importId,
        restartKey,
      }: ScheduleDiscordLeaveOptions) {
        yield* schedule("chat-import-discord-leave", {
          payload: { importId },
          idempotencyKey: restartableKey(`${importId}-leave`, restartKey),
          attempts: CHAT_IMPORT_JOB_ATTEMPTS,
          backoff: CHAT_IMPORT_JOB_BACKOFF,
        });
      }),
      materializeDmPair: Effect.fn("chatImport.scheduleDmPair")(function* ({
        importId,
        fromSourceUserId,
        toSourceUserId,
        restartKey,
      }: ScheduleSlackDmPairOptions) {
        yield* schedule("chat-import-materialize-dm-pair", {
          payload: { importId, fromSourceUserId, toSourceUserId },
          idempotencyKey: restartableKey(
            `${importId}-dm-${fromSourceUserId}-${toSourceUserId}`,
            restartKey,
          ),
          attempts: CHAT_IMPORT_JOB_ATTEMPTS,
          backoff: CHAT_IMPORT_JOB_BACKOFF,
        });
      }),
      memberSuggestions: Effect.fn("chatImport.scheduleMemberSuggestions")(function* ({
        importId,
        run,
      }: ScheduleMemberSuggestionsOptions) {
        yield* schedule("chat-import-suggest-member-matches", {
          payload: { importId },
          idempotencyKey: `${importId}-suggest-${run}`,
          attempts: CHAT_IMPORT_JOB_ATTEMPTS,
          backoff: CHAT_IMPORT_JOB_BACKOFF,
        });
      }),
      classifyReplyChains: Effect.fn("chatImport.scheduleReplyChainClassification")(function* ({
        importId,
      }: ScheduleReplyChainsOptions) {
        const now = yield* Clock.currentTimeMillis;

        const bucket = Math.floor(now / Duration.toMillis(REPLY_CHAINS_KEY_BUCKET));

        yield* schedule("chat-import-classify-reply-chains", {
          payload: { importId },
          idempotencyKey: `${importId}-reply-chains-${bucket}`,
          attempts: CHAT_IMPORT_JOB_ATTEMPTS,
          backoff: CHAT_IMPORT_JOB_BACKOFF,
        });
      }),
      structure: Effect.fn("chatImport.scheduleStructure")(function* ({
        importId,
        step,
        delayMs,
        restartKey,
      }: ScheduleImportStructureOptions) {
        yield* schedule("chat-import-structure", {
          payload: { importId, step, ...restartPayload(restartKey) },
          idempotencyKey: restartableKey(`${importId}-structure-${step}`, restartKey),
          attempts: CHAT_IMPORT_JOB_ATTEMPTS,
          backoff: CHAT_IMPORT_JOB_BACKOFF,
          ...delayOption(delayMs),
        });
      }),
      bindReferences: Effect.fn("chatImport.scheduleBindReferences")(function* ({
        importId,
        source,
        cursor,
      }: ScheduleImportBindReferencesOptions) {
        const now = yield* Clock.currentTimeMillis;

        const position =
          cursor ?? `start-${Math.floor(now / Duration.toMillis(REFERENCES_START_KEY_BUCKET))}`;

        yield* schedule("chat-import-bind-references", {
          payload: { importId, source, ...(cursor === undefined ? {} : { cursor }) },
          idempotencyKey: `${importId}-bind-references-${source}-${position}`,
          attempts: CHAT_IMPORT_JOB_ATTEMPTS,
          backoff: CHAT_IMPORT_JOB_BACKOFF,
        });
      }),
      historyPromises: Effect.fn("chatImport.scheduleHistoryPromises")(function* ({
        importId,
        cursor,
      }: ScheduleImportHistoryPromisesOptions) {
        yield* schedule("chat-import-history-promises", {
          payload: { importId, ...(cursor === undefined ? {} : { cursor }) },
          idempotencyKey: `${importId}-history-promises-${cursor ?? "start"}`,
          attempts: CHAT_IMPORT_JOB_ATTEMPTS,
          backoff: CHAT_IMPORT_JOB_BACKOFF,
        });
      }),
    };
  }),
);
