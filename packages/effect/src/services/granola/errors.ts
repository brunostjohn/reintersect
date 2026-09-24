import { Schema } from "effect";

export class GranolaBadRequestError extends Schema.TaggedError<GranolaBadRequestError>()(
  "GranolaBadRequestError",
  { endpoint: Schema.String, status: Schema.Number },
) {}

export class GranolaUnauthorizedError extends Schema.TaggedError<GranolaUnauthorizedError>()(
  "GranolaUnauthorizedError",
  { endpoint: Schema.String, status: Schema.Number },
) {}

export class GranolaForbiddenError extends Schema.TaggedError<GranolaForbiddenError>()(
  "GranolaForbiddenError",
  { endpoint: Schema.String, status: Schema.Number },
) {}

export class GranolaNotFoundError extends Schema.TaggedError<GranolaNotFoundError>()(
  "GranolaNotFoundError",
  { endpoint: Schema.String, status: Schema.Number },
) {}

export class GranolaRateLimitedError extends Schema.TaggedError<GranolaRateLimitedError>()(
  "GranolaRateLimitedError",
  { endpoint: Schema.String, status: Schema.Number },
) {}

export class GranolaUnavailableError extends Schema.TaggedError<GranolaUnavailableError>()(
  "GranolaUnavailableError",
  { endpoint: Schema.String, status: Schema.optional(Schema.Number) },
) {}

export class GranolaInvalidResponseError extends Schema.TaggedError<GranolaInvalidResponseError>()(
  "GranolaInvalidResponseError",
  { endpoint: Schema.String, status: Schema.Number },
) {}

export type GranolaError =
  | GranolaBadRequestError
  | GranolaUnauthorizedError
  | GranolaForbiddenError
  | GranolaNotFoundError
  | GranolaRateLimitedError
  | GranolaUnavailableError
  | GranolaInvalidResponseError;
