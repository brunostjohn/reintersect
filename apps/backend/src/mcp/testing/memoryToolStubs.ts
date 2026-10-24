import { AgentMemory, MemoryRepositoryAccess } from "@reintersect/agent-memory";
import {
  GithubCoding,
  MemoryScheduling,
  SearchSyncScheduler,
} from "@reintersect/background-jobs/services";
import { AnalyticsService } from "@reintersect/effect/services";
import { Effect, Layer } from "effect";

export const MemoryToolStubs = Layer.mergeAll(
  Layer.succeed(AgentMemory, {} as unknown as AgentMemory),
  Layer.succeed(MemoryRepositoryAccess, {
    repositoryIdByFullName: () => Effect.succeedNone,
    accessibleRepositoryIds: () => Effect.succeed({ verified: new Set<string>(), degraded: false }),
  }),
  Layer.succeed(GithubCoding, {} as unknown as GithubCoding),
  Layer.succeed(AnalyticsService, {} as unknown as AnalyticsService),
  Layer.succeed(MemoryScheduling, {} as unknown as MemoryScheduling["Type"]),
  Layer.succeed(SearchSyncScheduler, {
    scheduleAgentConversationMessagesSync: () => Effect.void,
    schedulePostSync: () => Effect.void,
    schedulePostDecisionSync: () => Effect.void,
    scheduleMemorySync: () => Effect.void,
    scheduleMemoriesSync: () => Effect.void,
    scheduleAssetSync: () => Effect.void,
    scheduleCallTranscriptSync: () => Effect.void,
    scheduleLinkSync: () => Effect.void,
  }),
);
