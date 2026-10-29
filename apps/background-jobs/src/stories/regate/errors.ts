import { Schema } from "effect";

export class StoryRegateRejectedError extends Schema.TaggedError<StoryRegateRejectedError>()(
  "StoryRegateRejectedError",
  { storyIds: Schema.Array(Schema.String), sourceKeys: Schema.Array(Schema.String) },
) {}

export class StoryRegateUnavailableError extends Schema.TaggedError<StoryRegateUnavailableError>()(
  "StoryRegateUnavailableError",
  { storyIds: Schema.Array(Schema.String) },
) {}
