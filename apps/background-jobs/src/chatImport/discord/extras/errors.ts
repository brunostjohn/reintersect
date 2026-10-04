import { Schema } from "effect";

export class DiscordImageUnavailableError extends Schema.TaggedError<DiscordImageUnavailableError>()(
  "DiscordImageUnavailableError",
  { reason: Schema.Literal("notFound", "tooLarge", "unsupported", "unavailable") },
) {}
