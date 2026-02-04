import { Schema } from "effect";

export class MeilisearchError extends Schema.TaggedError<MeilisearchError>("MeilisearchError")(
  "MeilisearchError",
  {
    originalError: Schema.Option(Schema.Any),
  },
) {}
