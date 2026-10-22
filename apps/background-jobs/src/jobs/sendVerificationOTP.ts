import { Resend } from "@reintersect/effect/services";
import { dev, shareUrl } from "@reintersect/effect/utils";
import { createLoginCodeEmail } from "@reintersect/emails";
import { Effect } from "effect";
import { SendVerificationOTPDefinition } from "#jobDefinitions/sendVerificationOTP";
import { renderedEmail } from "#lib/email";
import { implementJob, withExternalServiceResilience } from "#lib/jobs/index";

export const SendVerificationOTP = implementJob(SendVerificationOTPDefinition, {
  run: Effect.fn("SendVerificationOTPJob.run")(function* ({ email, otp }) {
    const resend = yield* Resend;

    yield* Effect.log("Sending verification OTP");

    if (dev) return;

    const message = yield* renderedEmail({
      from: "Reintersect <hello@reintersect.com>",
      to: email,
      subject: `Your login code for Reintersect is ${otp}.`,
      react: createLoginCodeEmail({ validationCode: otp, assetOrigin: shareUrl }),
    });

    yield* resend.emails.send(message).pipe(
      withExternalServiceResilience("Failed to send verification OTP", {}),
      Effect.tap(() => Effect.log("Verification OTP sent")),
    );
  }),
});
