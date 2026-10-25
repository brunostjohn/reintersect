import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ForgetVoiceDefinition = defineJob({
  id: "forget-voice",
  payload: Schema.Struct({
    personId: Schema.String,
    requestedByMemberId: Schema.String,
    scope: Schema.Literal("self", "other"),
  }),
});
