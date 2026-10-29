import { Schema } from "effect";

export class StoryEvidencePurgeRejectedError extends Schema.TaggedError<StoryEvidencePurgeRejectedError>()(
  "StoryEvidencePurgeRejectedError",
  { storyIds: Schema.Array(Schema.String) },
) {}
