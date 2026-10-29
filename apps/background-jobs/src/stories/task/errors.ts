import { Schema } from "effect";
import { STORY_TASKS } from "#stories/model/routes";

export class StoryModelCallError extends Schema.TaggedError<StoryModelCallError>()(
  "StoryModelCallError",
  {
    model: Schema.String,
    failure: Schema.Literal("transport", "unavailable", "rejected"),
    status: Schema.NullOr(Schema.Number),
    message: Schema.String,
  },
) {}

export class StoryTaskFailedError extends Schema.TaggedError<StoryTaskFailedError>()(
  "StoryTaskFailedError",
  {
    task: Schema.Literal(...STORY_TASKS),
    reason: Schema.Literal("invalid", "unavailable", "rejected"),
    model: Schema.String,
    costUsd: Schema.NullOr(Schema.Number),
  },
) {}
