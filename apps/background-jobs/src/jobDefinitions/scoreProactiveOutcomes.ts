import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ScoreProactiveOutcomesDefinition = defineJob({
  id: "score-proactive-outcomes",
  payload: Schema.Struct({}),
  concurrency: 1,
});
