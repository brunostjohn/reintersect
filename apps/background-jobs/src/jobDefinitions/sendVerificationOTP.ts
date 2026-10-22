import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const SendVerificationOTPDefinition = defineJob({
  id: "send-verification-otp",
  payload: Schema.Struct({
    email: Schema.String,
    otp: Schema.String,
  }),
});
