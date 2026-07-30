import { Config, Effect, Option, Redacted } from "effect";
import {
  type CreateContactOptions,
  type CreateContactRequestOptions,
  type CreateEmailOptions,
  type CreateEmailRequestOptions,
  type LegacyCreateContactOptions,
  type ListContactsOptions,
  Resend as ResendClient,
  type Response,
} from "resend";
import {
  type AnyResendCause,
  CreateContactError,
  CreateResendClientError,
  ListContactsError,
  ResendError,
  SendEmailError,
} from "#errors/index";

const wrapResendMethod = <
  // biome-ignore lint/suspicious/noExplicitAny: any is fine in this context
  T extends (...args: any[]) => Promise<Response<any>>,
  E extends AnyResendCause,
>(
  scope: string,
  method: T,
  cause: Option.Option<E>,
) =>
  Effect.fn(`resend.${scope}.${method.name}`)(function* (...args: Parameters<T>) {
    return yield* Effect.tryPromise<NonNullable<Awaited<ReturnType<T>>["data"]>, ResendError>({
      try: async () => {
        const result = await method(...args);

        if (result.error) {
          throw new Error("Resend API error", { cause: result.error });
        }

        if (result.data) {
          return result.data;
        }

        throw new Error("Unexpected Resend API response", { cause: result as unknown as Error });
      },
      catch: (error) =>
        error instanceof Error && error.cause
          ? new ResendError({ cause, originalError: error.cause })
          : new ResendError({ cause, originalError: error }),
    });
  });

export class Resend extends Effect.Service<Resend>()("@reintersect/backend/resend/Resend", {
  effect: Effect.gen(function* () {
    const resendApiKey = yield* Config.redacted("RESEND_API_KEY");

    const resend = yield* Effect.try({
      try: () => new ResendClient(Redacted.value(resendApiKey)),
      catch: (error) =>
        new ResendError({
          cause: Option.some(
            new CreateResendClientError({ message: "Failed to create Resend client" }),
          ),
          originalError: error,
        }),
    }).pipe(Effect.withSpan("resend.createClient"));

    return {
      emails: {
        send: wrapResendMethod(
          "emails",
          (payload: CreateEmailOptions, options?: CreateEmailRequestOptions) =>
            resend.emails.send(payload, options),
          Option.some(new SendEmailError({ message: "Failed to send email" })),
        ),
      },
      contacts: {
        create: wrapResendMethod(
          "contacts",
          (
            payload: CreateContactOptions | LegacyCreateContactOptions,
            options?: CreateContactRequestOptions,
          ) => resend.contacts.create(payload, options),
          Option.some(new CreateContactError({ message: "Failed to create contact" })),
        ),
        list: wrapResendMethod(
          "contacts",
          (options?: ListContactsOptions) => resend.contacts.list(options),
          Option.some(new ListContactsError({ message: "Failed to list contacts" })),
        ),
      },
    };
  }),
}) {}
