import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const RecordUserConvertedInMarketingDefinition = defineJob({
  id: "record-user-converted-in-marketing",
  payload: Schema.Struct({
    organizationId: Schema.String,
    plan: Schema.String,
  }),
});
