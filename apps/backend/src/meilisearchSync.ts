import {
  BackgroundJobs,
  SEARCH_SYNC_JOB_OPTIONS,
  searchSyncDeduplication,
} from "@reintersect/background-jobs";
import { Effect } from "effect";

export const scheduleUserMembersSync = Effect.fn("search.scheduleUserMembersSync")(function* (
  userId: string,
) {
  const schedule = yield* BackgroundJobs;

  yield* schedule("sync-user-members-to-meilisearch", {
    payload: { userId },
    ...SEARCH_SYNC_JOB_OPTIONS,
    deduplication: searchSyncDeduplication(`user-members:${userId}`),
  }).pipe(
    Effect.catchAll((error) =>
      Effect.logError("Failed to schedule user member search sync", { cause: error, userId }),
    ),
  );
});

export const schedulePostSync = Effect.fn("search.schedulePostSync")(function* (postId: string) {
  const schedule = yield* BackgroundJobs;

  yield* schedule("sync-post-to-meilisearch", {
    payload: { postId },
    ...SEARCH_SYNC_JOB_OPTIONS,
    deduplication: searchSyncDeduplication(`post:${postId}`),
  }).pipe(
    Effect.catchAll((error) =>
      Effect.logError("Failed to schedule post search sync", { cause: error, postId }),
    ),
  );
});

export const schedulePostDecisionSync = Effect.fn("search.schedulePostDecisionSync")(function* (
  postId: string,
) {
  const schedule = yield* BackgroundJobs;

  yield* schedule("sync-post-decision-to-meilisearch", {
    payload: { postId },
    ...SEARCH_SYNC_JOB_OPTIONS,
    deduplication: searchSyncDeduplication(`post-decision:${postId}`),
  }).pipe(
    Effect.catchAll((error) =>
      Effect.logError("Failed to schedule post decision search sync", { cause: error, postId }),
    ),
  );
});

export const scheduleCommentSync = Effect.fn("search.scheduleCommentSync")(function* (
  commentId: string,
) {
  const schedule = yield* BackgroundJobs;

  yield* schedule("sync-comment-to-meilisearch", {
    payload: { commentId },
    ...SEARCH_SYNC_JOB_OPTIONS,
    deduplication: searchSyncDeduplication(`comment:${commentId}`),
  }).pipe(
    Effect.catchAll((error) =>
      Effect.logError("Failed to schedule comment search sync", { cause: error, commentId }),
    ),
  );
});

export const scheduleCircleSync = Effect.fn("search.scheduleCircleSync")(function* (
  teamId: string,
) {
  const schedule = yield* BackgroundJobs;

  yield* schedule("sync-circle-to-meilisearch", {
    payload: { teamId },
    ...SEARCH_SYNC_JOB_OPTIONS,
    deduplication: searchSyncDeduplication(`circle:${teamId}`),
  }).pipe(
    Effect.catchAll((error) =>
      Effect.logError("Failed to schedule circle search sync", { cause: error, teamId }),
    ),
  );
});
