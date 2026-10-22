import { MilestoneSchema } from "@reintersect/effect/schema";
import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const RecordUserActivationInMarketingDefinition = defineJob({
  id: "record-user-activation-in-marketing",
  payload: Schema.Struct({
    userId: Schema.String,
    milestone: MilestoneSchema,
  }),
});
