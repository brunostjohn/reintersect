import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const GenerateActivitySummaryDefinition = defineJob({
  id: "generate-activity-summary",
  payload: Schema.Struct({ memberId: Schema.String, subjectKey: Schema.String }),
});
