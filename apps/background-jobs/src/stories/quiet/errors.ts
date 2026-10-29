import { Schema } from "effect";

export class StoryQuietSweepFailedError extends Schema.TaggedError<StoryQuietSweepFailedError>()(
  "StoryQuietSweepFailedError",
  { storyIds: Schema.Array(Schema.String) },
) {}
