import { MAX_MEMORIES_PER_USE_MARK } from "@reintersect/agent-memory";
import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";
import { MemoryReinforcementReasonSchema } from "#memory/scheduling";

export const ReinforceMemoriesDefinition = defineJob({
  id: "reinforce-memories",
  payload: Schema.Struct({
    organizationId: Schema.String,
    memoryIds: Schema.Array(Schema.String).pipe(Schema.maxItems(MAX_MEMORIES_PER_USE_MARK)),
    reason: MemoryReinforcementReasonSchema,
    usedAtMillis: Schema.Number,
  }),
  concurrency: 4,
});
