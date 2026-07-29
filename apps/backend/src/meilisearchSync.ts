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
