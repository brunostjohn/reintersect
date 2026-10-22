import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const WarmModelAccountDefinition = defineJob({
  id: "warm-model-account",
  payload: Schema.Struct({
    authId: Schema.String,
    userId: Schema.String,
    dayLocal: Schema.String,
    plannedAt: Schema.Number,
  }),
  concurrency: 4,
});
