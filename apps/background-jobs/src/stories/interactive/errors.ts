import { StoryRejectReasonSchema } from "@reintersect/story-doc";
import { Schema } from "effect";

export class StoryAgentWriteRejectedError extends Schema.TaggedError<StoryAgentWriteRejectedError>()(
  "StoryAgentWriteRejectedError",
  { storyId: Schema.String, reason: StoryRejectReasonSchema },
) {}
