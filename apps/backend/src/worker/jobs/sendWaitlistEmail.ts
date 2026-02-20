import { Effect, Schema } from "effect";
import { createJob } from "@/worker/lib/jobs";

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
    //
  }),
});
