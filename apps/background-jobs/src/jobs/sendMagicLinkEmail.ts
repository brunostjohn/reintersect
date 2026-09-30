import { Resend } from "@reintersect/effect/services";
import { shareUrl } from "@reintersect/effect/utils";
import { createMagicLinkEmail } from "@reintersect/emails";
import { Effect, Schema } from "effect";
import { renderedEmail } from "#lib/email";
import { createJob, withExternalServiceResilience } from "#lib/jobs/index";

export const SendMagicLinkEmail = createJob({
  id: "send-magic-link-email",
  payload: Schema.Struct({
    email: Schema.String,
    url: Schema.String,
  }),
  run: Effect.fn("SendMagicLinkEmailJob.run")(function* ({ email, url }) {
    const resend = yield* Resend;

    yield* Effect.log("Sending magic link email");

    const message = yield* renderedEmail({
      from: "Reintersect <hello@reintersect.com>",
      to: email,
      subject: "Your login link for Reintersect.",
      react: createMagicLinkEmail({ url, assetOrigin: shareUrl }),
    });

    yield* resend.emails.send(message).pipe(
      withExternalServiceResilience("Failed to send magic link", {}),
      Effect.tap(() => Effect.log("Magic link email sent")),
    );
  }),
});
