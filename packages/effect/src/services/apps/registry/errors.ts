import { Schema } from "effect";

export class AppDomainLookupError extends Schema.TaggedError<AppDomainLookupError>()(
  "AppDomainLookupError",
  { hostname: Schema.String, reason: Schema.Literal("Unavailable", "TimedOut") },
) {}

export class AppDomainPendingError extends Schema.TaggedError<AppDomainPendingError>()(
  "AppDomainPendingError",
  { domainId: Schema.String },
) {}
