import { Schema } from "effect";

export class IntegrationBlockInsertFailedError extends Schema.TaggedError<IntegrationBlockInsertFailedError>()(
  "IntegrationBlockInsertFailedError",
  { reason: Schema.Literal("unavailable", "failed") },
) {}
