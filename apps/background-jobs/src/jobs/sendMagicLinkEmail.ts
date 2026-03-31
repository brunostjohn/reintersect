import { Resend } from "@reintersect/effect/services";
import { createMagicLinkEmail } from "@reintersect/emails";
import { Duration, Effect, Schedule, Schema } from "effect";
import { createJob } from "@/lib/jobs";

export const SendMagicLinkEmail = createJob({
  id: "send-magic-link-email",
  payload: Schema.Struct({
    email: Schema.String,
    url: Schema.String,
  }),
  run: Effect.fn("SendMagicLinkEmailJob.run")(function* ({ email, url }) {
    const resend = yield* Resend;

    yield* Effect.annotateCurrentSpan({ email, url });

    yield* Effect.log(`Sending magic link to ${email}`, { email, url });

    yield* resend.emails
      .send({
        from: "Reintersect <hello@reintersect.com>",
        to: email,
        subject: "Your login link for Reintersect.",
        react: createMagicLinkEmail({ url }),
      })
      .pipe(
        Effect.retry(Schedule.exponential(1000)),
        Effect.timeout(Duration.seconds(20)),
        Effect.onError((error) =>
          Effect.logError(`Failed to send magic link to ${email}`, { cause: error }),
        ),
        Effect.tap(() => Effect.log(`Magic link sent to ${email}`, { email, url })),
      );
  }),
});
