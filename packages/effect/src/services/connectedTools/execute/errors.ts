import { Schema } from "effect";

export class ConnectedToolNotFoundError extends Schema.TaggedError<ConnectedToolNotFoundError>()(
  "ConnectedToolNotFoundError",
  { slug: Schema.String, didYouMean: Schema.Array(Schema.String) },
) {}

export class ComposioToolGoneError extends Schema.TaggedError<ComposioToolGoneError>()(
  "ComposioToolGoneError",
  { slug: Schema.String },
) {}

export class ComposioToolVersionGoneError extends Schema.TaggedError<ComposioToolVersionGoneError>()(
  "ComposioToolVersionGoneError",
  { slug: Schema.String, version: Schema.String },
) {}

export class ComposioAccountGoneError extends Schema.TaggedError<ComposioAccountGoneError>()(
  "ComposioAccountGoneError",
  { slug: Schema.String },
) {}

export const ComposioRequestFailureReason = Schema.Literal(
  "rate-limited",
  "unavailable",
  "unauthorized",
  "rejected",
);

export type ComposioRequestFailureReason = typeof ComposioRequestFailureReason.Type;

export class ComposioRequestError extends Schema.TaggedError<ComposioRequestError>()(
  "ComposioRequestError",
  {
    slug: Schema.String,
    reason: ComposioRequestFailureReason,
    status: Schema.optional(Schema.Number),
    message: Schema.String,
  },
) {}

export class ComposioUpstreamBusyError extends Schema.TaggedError<ComposioUpstreamBusyError>()(
  "ComposioUpstreamBusyError",
  { slug: Schema.String, status: Schema.Number, message: Schema.String },
) {}
