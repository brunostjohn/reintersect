import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const GenerateHomeBriefDefinition = defineJob({
  id: "generate-home-brief",
  payload: Schema.Struct({ memberId: Schema.String, windowEndedAt: Schema.Number }),
});
