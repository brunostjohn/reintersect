import { Schema } from "effect";

export class StoryWriterUnavailableError extends Schema.TaggedError<StoryWriterUnavailableError>()(
  "StoryWriterUnavailableError",
  { storyId: Schema.String, pass: Schema.Literal("Audience", "Gate", "Readers") },
) {}

export class StoryDocUnseededError extends Schema.TaggedError<StoryDocUnseededError>()(
  "StoryDocUnseededError",
  { storyId: Schema.String },
) {}
