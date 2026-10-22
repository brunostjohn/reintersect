import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const RecordUserSignupInMarketingDefinition = defineJob({
  id: "record-user-signup-in-marketing",
  payload: Schema.Struct({
    userId: Schema.String,
  }),
});
