import { Schema } from "effect";

export class FirecrawlCreateCause extends Schema.TaggedError<FirecrawlCreateCause>()(
  "FirecrawlCreateCause",
  {
    originalError: Schema.Unknown,
  },
) {}

export class FirecrawlNotConfiguredCause extends Schema.TaggedError<FirecrawlNotConfiguredCause>()(
  "FirecrawlNotConfiguredCause",
  {},
) {}

export class FirecrawlScrapeCause extends Schema.TaggedError<FirecrawlScrapeCause>()(
  "FirecrawlScrapeCause",
  {
    originalError: Schema.Unknown,
    status: Schema.optional(Schema.Number),
  },
) {}

export class FirecrawlDecodeCause extends Schema.TaggedError<FirecrawlDecodeCause>()(
  "FirecrawlDecodeCause",
  {
    originalError: Schema.Unknown,
  },
) {}

export const FirecrawlCause = Schema.Union(
  FirecrawlCreateCause,
  FirecrawlNotConfiguredCause,
  FirecrawlScrapeCause,
  FirecrawlDecodeCause,
);
export type FirecrawlCause = Schema.Schema.Type<typeof FirecrawlCause>;

export class FirecrawlError extends Schema.TaggedError<FirecrawlError>()("FirecrawlError", {
  message: Schema.String,
  cause: FirecrawlCause,
  retryable: Schema.Boolean,
}) {}
