import type { AddJobError, GetQueueError } from "#exports/errors/index";
import { Context, type Effect } from "effect";

export interface ScheduleCallTranscriptSyncOptions {
  readonly callId: string;
  readonly transcriptVersion: number;
}

export interface LinkSyncReference {
  readonly organizationId: string;
  readonly externalRef: string;
}

export interface ScheduleMemoriesSyncOptions {
  readonly background: boolean;
}

export interface SearchSyncSchedulerService {
  scheduleAgentConversationMessagesSync: (
    conversationId: string,
  ) => Effect.Effect<void, AddJobError | GetQueueError>;
  schedulePostSync: (postId: string) => Effect.Effect<void, AddJobError | GetQueueError>;
  schedulePostDecisionSync: (postId: string) => Effect.Effect<void, AddJobError | GetQueueError>;
  scheduleMemorySync: (memoryId: string) => Effect.Effect<void, AddJobError | GetQueueError>;
  scheduleMemoriesSync: (
    memoryIds: ReadonlyArray<string>,
    options?: ScheduleMemoriesSyncOptions,
  ) => Effect.Effect<void, AddJobError | GetQueueError>;
  scheduleAssetSync: (fileUploadId: string) => Effect.Effect<void, AddJobError | GetQueueError>;
  scheduleCallTranscriptSync: (
    options: ScheduleCallTranscriptSyncOptions,
  ) => Effect.Effect<void, AddJobError | GetQueueError>;
  scheduleLinkSync: (
    reference: LinkSyncReference,
  ) => Effect.Effect<void, AddJobError | GetQueueError>;
}

export class SearchSyncScheduler extends Context.Tag(
  "@reintersect/background-jobs/SearchSyncScheduler",
)<SearchSyncScheduler, SearchSyncSchedulerService>() {}
