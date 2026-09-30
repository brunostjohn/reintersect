import { Schema } from "effect";

export class InboundMimeError extends Schema.TaggedError<InboundMimeError>()(
  "InboundMimeError",
  {},
) {}

export class InboundDeliveryError extends Schema.TaggedError<InboundDeliveryError>()(
  "InboundDeliveryError",
  { status: Schema.optional(Schema.Number) },
) {}
