import { AgentMemory } from "@reintersect/agent-memory";
import { Effect } from "effect";
import { RetractMemoriesDefinition } from "#jobDefinitions/retractMemories";
import { implementJob } from "#lib/jobs/index";
import { refreshProfilesPromptly } from "#memory/followups";
import { SearchSyncScheduler } from "#services/searchSync";

export const RetractMemories = implementJob(RetractMemoriesDefinition, {
  run: Effect.fn("jobs.retractMemories")(function* ({ memoryIds, organizationId }) {
    const agentMemory = yield* AgentMemory;
    const searchSync = yield* SearchSyncScheduler;

    const { retracted, touchedScopes } = yield* agentMemory.retractMemories({
      memoryIds,
      organizationId,
    });

    yield* Effect.forEach(retracted, (memoryId) => searchSync.scheduleMemorySync(memoryId), {
      concurrency: 4,
      discard: true,
    });
    yield* refreshProfilesPromptly(touchedScopes);
    yield* Effect.annotateCurrentSpan({ "memory.retracted": retracted.length });
  }),
});
