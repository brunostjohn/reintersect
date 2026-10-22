import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const OnboardUserInMarketingDefinition = defineJob({
  id: "onboard-user-in-marketing",
  payload: Schema.Struct({
    userId: Schema.String,
    source: Schema.Literal("selfOnboarded", "waitlist", "invited", "autoJoined"),
  }),
});
