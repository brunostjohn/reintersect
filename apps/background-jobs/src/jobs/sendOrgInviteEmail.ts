import { Resend } from "@reintersect/effect/services";
import { appUrl, dev } from "@reintersect/effect/utils";
import { createOrgInviteEmail } from "@reintersect/emails";
import { Duration, Effect, Schedule, Schema } from "effect";
import { createJob } from "@/lib/jobs";

export const SendOrgInviteEmail = createJob({
  id: "send-org-invite-email",
  payload: Schema.Struct({
    email: Schema.String,
    inviterName: Schema.String,
    organizationName: Schema.String,
    id: Schema.String,
  }),
  run: Effect.fn("SendOrgInviteEmailJob.run")(function* ({
    email,
    inviterName,
    organizationName,
    id,
  }) {
    const inviteLink = `${appUrl}/auth/accept-invite?id=${encodeURIComponent(id)}&email=${encodeURIComponent(email)}`;

    if (dev) {
      yield* Effect.logDebug({ email, inviteLink, inviterName, organizationName });
      return;
    }

    const resend = yield* Resend;

    yield* resend.emails
      .send({
        from: "Reintersect <hello@reintersect.com>",
        to: email,
        subject: `${inviterName} has invited you to join ${organizationName} on Reintersect.`,
        react: createOrgInviteEmail({
          url: inviteLink,
          inviterName,
          organizationName,
        }),
      })
      .pipe(
        Effect.retry(Schedule.exponential(1000)),
        Effect.timeout(Duration.seconds(20)),
        Effect.onError((error) =>
          Effect.logError(`Failed to send org invite email to ${email}`, { cause: error }),
        ),
        Effect.tap(() =>
          Effect.log(`Org invite email sent to ${email}`, {
            email,
            inviteLink,
            inviterName,
            organizationName,
          }),
        ),
      );
  }),
});
