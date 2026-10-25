import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ForgetRemovedMemberVoiceDefinition = defineJob({
  id: "forget-removed-member-voice",
  payload: Schema.Struct({ memberId: Schema.String }),
});
