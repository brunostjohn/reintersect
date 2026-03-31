import { Schema } from "effect";

export const OTPFormSchema = Schema.Struct({
  otp: Schema.String.annotations({
    default: "",
  }).pipe(
    Schema.minLength(6),
    Schema.maxLength(6),
    Schema.filter((s) => /^\d+$/.test(s)),
  ),
}).pipe(Schema.mutable);

export type OTPForm = Schema.Schema.Type<typeof OTPFormSchema>;
