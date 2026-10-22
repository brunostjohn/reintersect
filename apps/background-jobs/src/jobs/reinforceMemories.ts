import { Effect } from "effect";
import { ReinforceMemoriesDefinition } from "#jobDefinitions/reinforceMemories";
import { implementJob } from "#lib/jobs/index";
import { logMemoryOff, memoryEnabled } from "#memory/flag";
import { recordMemoryUses } from "#memory/usage";

export const ReinforceMemories = implementJob(ReinforceMemoriesDefinition, {
  run: Effect.fn("jobs.reinforceMemories")(function* ({
    memoryIds,
    organizationId,
    reason,
    usedAtMillis,
  }) {
    const enabled = yield* memoryEnabled({ organizationId });

    if (!enabled) {
      return yield* logMemoryOff({ job: "reinforce-memories", organizationId });
    }

    yield* recordMemoryUses({
      memoryIds,
      organizationId,
      reason,
      usedAt: new Date(usedAtMillis),
    });
  }),
});
