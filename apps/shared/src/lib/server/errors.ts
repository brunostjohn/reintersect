import { Schema } from "effect";

export class SharedRecapMissingError extends Schema.TaggedError<SharedRecapMissingError>()(
  "SharedRecapMissingError",
  {},
) {}

export class SharedRecapNotReadyError extends Schema.TaggedError<SharedRecapNotReadyError>()(
  "SharedRecapNotReadyError",
  {},
) {}

const SharedRecapUnavailableReason = Schema.Literal(
  "rateLimited",
  "upstream",
  "unreachable",
  "timeout",
);

export class SharedRecapUnavailableError extends Schema.TaggedError<SharedRecapUnavailableError>()(
  "SharedRecapUnavailableError",
  { reason: SharedRecapUnavailableReason },
) {}

export type SharedRecapFailure =
  | SharedRecapMissingError
  | SharedRecapNotReadyError
  | SharedRecapUnavailableError;

export class SharedRsvpMissingError extends Schema.TaggedError<SharedRsvpMissingError>()(
  "SharedRsvpMissingError",
  {},
) {}

export class SharedRsvpUnavailableError extends Schema.TaggedError<SharedRsvpUnavailableError>()(
  "SharedRsvpUnavailableError",
  { reason: SharedRecapUnavailableReason },
) {}

export class SharedRsvpClosedError extends Schema.TaggedError<SharedRsvpClosedError>()(
  "SharedRsvpClosedError",
  { reason: Schema.Literal("live", "ended", "cancelled") },
) {}

export type SharedRsvpFailure = SharedRsvpMissingError | SharedRsvpUnavailableError;

export class SharedPublicLinkMissingError extends Schema.TaggedError<SharedPublicLinkMissingError>()(
  "SharedPublicLinkMissingError",
  {},
) {}

export class SharedPublicLinkUnavailableError extends Schema.TaggedError<SharedPublicLinkUnavailableError>()(
  "SharedPublicLinkUnavailableError",
  { reason: SharedRecapUnavailableReason },
) {}
