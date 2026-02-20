import { Effect, Schedule, Schema } from "effect";
import { sendLoginCodeEmail } from "@/emails";
import { createJob } from "@/worker/lib/jobs";

export const SendVerificationOTP = createJob({
  id: "send-verification-otp",
  payload: Schema.Struct({
    email: Schema.String,
    otp: Schema.String,
  }),
  run: Effect.fn("SendVerificationOTPJob.run")(function* ({ email, otp }) {
    yield* Effect.annotateCurrentSpan({ email, otp });

    yield* sendLoginCodeEmail({ email, otp }).pipe(Effect.retry(Schedule.exponential(1000)));
  }),
});
