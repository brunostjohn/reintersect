import { Schema } from "effect";

export class StoryBriefModelUnavailableError extends Schema.TaggedError<StoryBriefModelUnavailableError>()(
  "StoryBriefModelUnavailableError",
  { organizationId: Schema.String, keys: Schema.Number },
) {}
