import { MAX_MEMORIES_PER_USE_MARK } from "@reintersect/agent-memory";
import { Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { logMemoryOff, memoryEnabled } from "#memory/flag";
import { MemoryReinforcementReasonSchema } from "#memory/scheduling";
import { recordMemoryUses } from "#memory/usage";

export const ReinforceMemories = createJob({
  id: "reinforce-memories",
  payload: Schema.Struct({
    organizationId: Schema.String,
    memoryIds: Schema.Array(Schema.String).pipe(Schema.maxItems(MAX_MEMORIES_PER_USE_MARK)),
    reason: MemoryReinforcementReasonSchema,
    usedAtMillis: Schema.Number,
  }),
  concurrency: 4,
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
