import { Schema } from "effect";

export class SendEmailError extends Schema.TaggedError<SendEmailError>()("SendEmailError", {
  message: Schema.String,
}) {}

export class CreateResendClientError extends Schema.TaggedError<CreateResendClientError>()(
  "CreateResendClientError",
  {
    message: Schema.String,
  },
) {}

export class CreateContactError extends Schema.TaggedError<CreateContactError>()(
  "CreateContactError",
  {
    message: Schema.String,
  },
) {}

export class ListContactsError extends Schema.TaggedError<ListContactsError>()(
  "ListContactsError",
  {
    message: Schema.String,
  },
) {}

export type AnyResendCause =
  | SendEmailError
  | CreateResendClientError
  | CreateContactError
  | ListContactsError;

export class ResendError extends Schema.TaggedError<ResendError>()("ResendError", {
  cause: Schema.Option(
    Schema.Union(
      SendEmailError,
      CreateResendClientError,
      CreateContactError,
      CreateResendClientError,
      ListContactsError,
    ),
  ),
  originalError: Schema.optional(Schema.Any),
}) {}
