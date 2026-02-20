import { Effect, Schedule, Schema } from "effect";
import { dev } from "@/dev";
import { sendOrgInviteEmail } from "@/emails";
import { appUrl } from "@/utils";
import { createJob } from "@/worker/lib/jobs";

export const SendOrgInviteEmail = createJob({
  id: "send-org-invite-email",
  payload: Schema.Struct({
    email: Schema.String,
    url: Schema.String,
    inviterName: Schema.String,
    organizationName: Schema.String,
    id: Schema.String,
  }),
  run: Effect.fn("SendOrgInviteEmailJob.run")(function* ({
    email,
    url,
    inviterName,
    organizationName,
    id,
  }) {
    const inviteLink = `${appUrl}/auth/accept-invite?id=${encodeURIComponent(id)}`;

    if (dev) {
      yield* Effect.logDebug({ email, inviteLink, inviterName, organizationName });
    }

    yield* sendOrgInviteEmail({
      email,
      url,
      inviterName,
      organizationName,
    }).pipe(Effect.retry(Schedule.exponential(1000)));
  }),
});
