import { Resend } from "@reintersect/effect/services";
import { dev } from "@reintersect/effect/utils";
import { createLoginCodeEmail } from "@reintersect/emails";
import { Duration, Effect, Schedule, Schema } from "effect";
import { createJob } from "@/lib/jobs";

export const SendVerificationOTP = createJob({
  id: "send-verification-otp",
  payload: Schema.Struct({
    email: Schema.String,
    otp: Schema.String,
  }),
  run: Effect.fn("SendVerificationOTPJob.run")(function* ({ email, otp }) {
    const resend = yield* Resend;

    yield* Effect.annotateCurrentSpan({ email, otp });

    yield* Effect.log(`Sending verification OTP to ${email}`, { email, otp });

    if (dev) return;

    yield* resend.emails
      .send({
        from: "Reintersect <hello@reintersect.com>",
        to: email,
        subject: `Your login code for Reintersect is ${otp}.`,
        react: createLoginCodeEmail({ validationCode: otp }),
      })
      .pipe(
        Effect.retry(Schedule.exponential(1000)),
        Effect.timeout(Duration.seconds(20)),
        Effect.onError((error) =>
          Effect.logError(`Failed to send verification OTP to ${email}`, { cause: error }),
        ),
        Effect.tap(() => Effect.log(`Verification OTP sent to ${email}`, { email, otp })),
      );
  }),
});
