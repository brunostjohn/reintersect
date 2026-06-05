import { Resend } from "@reintersect/effect/services";
import { createMagicLinkEmail } from "@reintersect/emails";
import { Effect, Schema } from "effect";
import { createJob, withExternalServiceResilience } from "@/lib/jobs";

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
        withExternalServiceResilience(`Failed to send magic link to ${email}`, { email }),
        Effect.tap(() => Effect.log(`Magic link sent to ${email}`, { email, url })),
      );
  }),
});
