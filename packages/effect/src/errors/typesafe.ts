import { Schema } from "effect";

export class TypeSafeRateLimitedCause extends Schema.TaggedError<TypeSafeRateLimitedCause>()(
  "TypeSafeRateLimitedCause",
  {
    retryAfterMs: Schema.Option(Schema.Number),
  },
) {}

export class TypeSafeOverloadedCause extends Schema.TaggedError<TypeSafeOverloadedCause>()(
  "TypeSafeOverloadedCause",
  {},
) {}

export class TypeSafeUnauthorizedCause extends Schema.TaggedError<TypeSafeUnauthorizedCause>()(
  "TypeSafeUnauthorizedCause",
  {},
) {}

export class TypeSafeInvalidRequestCause extends Schema.TaggedError<TypeSafeInvalidRequestCause>()(
  "TypeSafeInvalidRequestCause",
  {
    message: Schema.String,
  },
) {}

export class TypeSafeConnectionCause extends Schema.TaggedError<TypeSafeConnectionCause>()(
  "TypeSafeConnectionCause",
  {
    message: Schema.String,
  },
) {}

export class TypeSafeServerCause extends Schema.TaggedError<TypeSafeServerCause>()(
  "TypeSafeServerCause",
  {
    status: Schema.Number,
    message: Schema.String,
  },
) {}

const RetryableTypeSafeCause = Schema.Union(
  TypeSafeRateLimitedCause,
  TypeSafeOverloadedCause,
  TypeSafeConnectionCause,
  TypeSafeServerCause,
);

export const TypeSafeRequestCause = Schema.Union(
  TypeSafeRateLimitedCause,
  TypeSafeOverloadedCause,
  TypeSafeUnauthorizedCause,
  TypeSafeInvalidRequestCause,
  TypeSafeConnectionCause,
  TypeSafeServerCause,
);
export type TypeSafeRequestCause = Schema.Schema.Type<typeof TypeSafeRequestCause>;

export class TypeSafeRequestError extends Schema.TaggedError<TypeSafeRequestError>()(
  "TypeSafeRequestError",
  {
    message: Schema.String,
    cause: TypeSafeRequestCause,
  },
) {}

export class TypeSafeUnavailableError extends Schema.TaggedError<TypeSafeUnavailableError>()(
  "TypeSafeUnavailableError",
  {
    message: Schema.String,
  },
) {}

export const isRetryableTypeSafeError = (error: unknown) =>
  error instanceof TypeSafeRequestError && Schema.is(RetryableTypeSafeCause)(error.cause);
