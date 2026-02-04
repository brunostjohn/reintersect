import { Config, Effect, Option, Redacted } from "effect";
import {
  type CreateEmailOptions,
  type CreateEmailRequestOptions,
  Resend as ResendClient,
} from "resend";
import { ResendError, SendEmailError } from "@/errors";

export class Resend extends Effect.Service<Resend>()("@reintersect/backend/resend/Resend", {
  effect: Effect.gen(function* () {
    const resendApiKey = yield* Config.redacted("RESEND_API_KEY");

    const resend = yield* Effect.try({
      try: () => new ResendClient(Redacted.value(resendApiKey)),
      catch: (error) => new ResendError({ cause: Option.none(), originalError: error }),
    }).pipe(Effect.withSpan("resend.createClient"));

    return {
      emails: {
        send: (payload: CreateEmailOptions, options?: CreateEmailRequestOptions) =>
          Effect.tryPromise({
            try: async () => await resend.emails.send(payload, options),
            catch: (error) =>
              new ResendError({
                cause: Option.some(new SendEmailError({ message: "Failed to send email" })),
                originalError: error,
              }),
          }).pipe(Effect.withSpan("resend.emails.send")),
      },
    };
  }),
}) {}
