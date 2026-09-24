import type { AddJobError, GetQueueError } from "#exports/errors/index";
import { Context, type Effect } from "effect";

export interface SearchSyncSchedulerService {
  scheduleAgentConversationMessagesSync: (
    conversationId: string,
  ) => Effect.Effect<void, AddJobError | GetQueueError>;
  schedulePostSync: (postId: string) => Effect.Effect<void, AddJobError | GetQueueError>;
  schedulePostDecisionSync: (postId: string) => Effect.Effect<void, AddJobError | GetQueueError>;
  scheduleMemorySync: (memoryId: string) => Effect.Effect<void, AddJobError | GetQueueError>;
  scheduleAssetSync: (fileUploadId: string) => Effect.Effect<void, AddJobError | GetQueueError>;
}

export class SearchSyncScheduler extends Context.Tag(
  "@reintersect/background-jobs/SearchSyncScheduler",
)<SearchSyncScheduler, SearchSyncSchedulerService>() {}
