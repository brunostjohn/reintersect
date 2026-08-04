import { Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";

export const SendWaitlistEmail = createJob({
  id: "send-waitlist-invite-email",
  payload: Schema.Struct({
    email: Schema.String,
    url: Schema.String,
    inviterName: Schema.String,
    organizationName: Schema.String,
  }),
  run: Effect.fn("SendWaitlistEmailJob.run")(function* ({
    email,
    url,
    inviterName,
    organizationName,
  }) {
    yield* Effect.log("Skipping disabled waitlist email delivery", {
      hasEmail: email.length > 0,
      hasInviterName: inviterName.length > 0,
      hasOrganizationName: organizationName.length > 0,
      hasUrl: url.length > 0,
    });
  }),
});
