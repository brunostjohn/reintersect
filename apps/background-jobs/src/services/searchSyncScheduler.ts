import { Array, Effect, Layer } from "effect";
import {
  BACKGROUND_SEARCH_SYNC_PRIORITY,
  MEMORY_SYNC_BATCH_SIZE,
  SEARCH_SYNC_JOB_OPTIONS,
  searchSyncDeduplication,
} from "#exports/searchSync";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import {
  type LinkSyncReference,
  type ScheduleCallTranscriptSyncOptions,
  type ScheduleMemoriesSyncOptions,
  SearchSyncScheduler,
} from "./searchSync";

export const SearchSyncSchedulerLive = Layer.effect(
  SearchSyncScheduler,
  Effect.gen(function* () {
    const schedule = yield* BackgroundJobs;

    return {
      scheduleAgentConversationMessagesSync: Effect.fn(
        "search.scheduleAgentConversationMessagesSync",
      )(function* (conversationId: string) {
        yield* schedule("sync-agent-conversation-messages-to-meilisearch", {
          payload: { conversationId },
          ...SEARCH_SYNC_JOB_OPTIONS,
          deduplication: searchSyncDeduplication(`agent-messages:${conversationId}`),
        });
      }),
      schedulePostSync: Effect.fn("search.schedulePostSync")(function* (postId: string) {
        yield* schedule("sync-post-to-meilisearch", {
          payload: { postId },
          ...SEARCH_SYNC_JOB_OPTIONS,
          deduplication: searchSyncDeduplication(`post:${postId}`),
        });
      }),
      schedulePostDecisionSync: Effect.fn("search.schedulePostDecisionSync")(function* (
        postId: string,
      ) {
        yield* schedule("sync-post-decision-to-meilisearch", {
          payload: { postId },
          ...SEARCH_SYNC_JOB_OPTIONS,
          deduplication: searchSyncDeduplication(`post-decision:${postId}`),
        });
      }),
      scheduleMemorySync: Effect.fn("search.scheduleMemorySync")(function* (memoryId: string) {
        yield* schedule("sync-memories-to-meilisearch", {
          payload: { memoryIds: Array.of(memoryId) },
          ...SEARCH_SYNC_JOB_OPTIONS,
          deduplication: searchSyncDeduplication(`memory:${memoryId}`),
        });
      }),
      scheduleMemoriesSync: Effect.fn("search.scheduleMemoriesSync")(function* (
        memoryIds: ReadonlyArray<string>,
        options?: ScheduleMemoriesSyncOptions,
      ) {
        yield* Effect.forEach(
          Array.chunksOf(Array.dedupe(memoryIds), MEMORY_SYNC_BATCH_SIZE),
          (chunk) =>
            schedule("sync-memories-to-meilisearch", {
              payload: { memoryIds: chunk },
              ...SEARCH_SYNC_JOB_OPTIONS,
              ...(options?.background === true
                ? { priority: BACKGROUND_SEARCH_SYNC_PRIORITY }
                : {}),
            }),
          { discard: true },
        );
      }),
      scheduleAssetSync: Effect.fn("search.scheduleAssetSync")(function* (fileUploadId: string) {
        yield* schedule("sync-asset-to-meilisearch", {
          payload: { fileUploadId },
          ...SEARCH_SYNC_JOB_OPTIONS,
          deduplication: searchSyncDeduplication(`asset:${fileUploadId}`),
        });
      }),
      scheduleCallTranscriptSync: Effect.fn("search.scheduleCallTranscriptSync")(function* ({
        callId,
        transcriptVersion,
      }: ScheduleCallTranscriptSyncOptions) {
        yield* schedule("sync-call-transcript-to-meilisearch", {
          payload: { callId, transcriptVersion },
          ...SEARCH_SYNC_JOB_OPTIONS,
          deduplication: searchSyncDeduplication(`call-transcript:${callId}`),
        });
      }),
      scheduleLinkSync: Effect.fn("search.scheduleLinkSync")(function* ({
        externalRef,
        organizationId,
      }: LinkSyncReference) {
        yield* schedule("sync-link-to-meilisearch", {
          payload: { externalRef, organizationId },
          ...SEARCH_SYNC_JOB_OPTIONS,
          deduplication: searchSyncDeduplication(`link:${organizationId}:${externalRef}`),
        });
      }),
    };
  }),
);
