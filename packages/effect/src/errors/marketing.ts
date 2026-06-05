import { Schema } from "effect";

export class MarketingCaptureEventError extends Schema.TaggedError<MarketingCaptureEventError>(
  "MarketingCaptureEventError",
)("MarketingCaptureEventError", {
  message: Schema.String,
  cause: Schema.optional(Schema.Unknown),
}) {}

export const MarketingCause = Schema.Union(MarketingCaptureEventError);
export type MarketingCause = Schema.Schema.Type<typeof MarketingCause>;

export class MarketingError extends Schema.TaggedError<MarketingError>("MarketingError")(
  "MarketingError",
  {
    message: Schema.String,
    cause: MarketingCause,
  },
) {}
