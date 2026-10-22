import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const LearnAnswerStyleDefinition = defineJob({
  id: "learn-answer-style",
  payload: Schema.Struct({ feedbackId: Schema.String }),
  concurrency: 2,
});
