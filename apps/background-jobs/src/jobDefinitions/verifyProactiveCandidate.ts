import { Schema } from "effect";
import { ProactiveCandidateSchema } from "#circleChat/proactive/candidate";
import { defineJob } from "#lib/jobs/defineJob";

export const VerifyProactiveCandidateDefinition = defineJob({
  id: "verify-proactive-candidate",
  payload: Schema.Struct({
    teamId: Schema.String,
    requestKey: Schema.String,
    candidate: ProactiveCandidateSchema,
  }),
});
