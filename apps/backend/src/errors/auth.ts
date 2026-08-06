import { HttpApiSchema } from "@effect/platform";
import { Schema } from "effect";

export class BetterAuthError extends Schema.TaggedError<BetterAuthError>()("BetterAuthError", {
  message: Schema.String,
  originalError: Schema.optional(Schema.Unknown),
}) {}

export class UnauthorizedError extends Schema.TaggedError<UnauthorizedError>()(
  "UnauthorizedError",
  {
    message: Schema.optional(Schema.String),
    cause: Schema.optional(Schema.Unknown),
  },
  HttpApiSchema.annotations({ status: 401 }),
) {}

export class UserAlreadyInvitedToThisOrganisationError extends Schema.TaggedError<UserAlreadyInvitedToThisOrganisationError>()(
  "UserAlreadyInvitedToThisOrganisationError",
  { message: Schema.String },
) {}

export class UserIsAlreadyAMemberOfThisOrganisationError extends Schema.TaggedError<UserIsAlreadyAMemberOfThisOrganisationError>()(
  "UserIsAlreadyAMemberOfThisOrganisationError",
  { message: Schema.String },
) {}
