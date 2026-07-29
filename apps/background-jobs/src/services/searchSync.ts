import type { AddJobError, GetQueueError } from "@/exports/errors";
import { Context, type Effect } from "effect";

export interface SearchSyncSchedulerService {
  schedulePostSync: (postId: string) => Effect.Effect<void, AddJobError | GetQueueError>;
}

export class SearchSyncScheduler extends Context.Tag(
  "@reintersect/background-jobs/SearchSyncScheduler",
)<SearchSyncScheduler, SearchSyncSchedulerService>() {}
