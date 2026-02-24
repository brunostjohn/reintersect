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
    yield* Effect.log(`Sending waitlist email to ${email}`, {
      email,
      url,
      inviterName,
      organizationName,
    });

    // yield* sendWaitlistEmail({
    //   email,
    //   url,
    //   inviterName,
    //   organizationName,
    // }).pipe(
    //   Effect.retry(Schedule.exponential(1000)),
    //   Effect.timeout(Duration.seconds(20)),
    //   Effect.onError((error) =>
    //     Effect.logError(`Failed to send waitlist email to ${email}`, { cause: error }),
    //   ),
    //   Effect.tap(() =>
    //     Effect.log(`Waitlist email sent to ${email}`, {
    //       email,
    //       url,
    //       inviterName,
    //       organizationName,
    //     }),
    //   ),
    // );
  }),
});
