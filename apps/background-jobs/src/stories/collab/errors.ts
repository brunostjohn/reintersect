import { Schema } from "effect";

export class StoryCollabUnavailableError extends Schema.TaggedError<StoryCollabUnavailableError>()(
  "StoryCollabUnavailableError",
  {
    storyId: Schema.String,
    reason: Schema.Literal("ownerUnavailable", "transport"),
  },
) {}

export class StoryCollabNotConfiguredError extends Schema.TaggedError<StoryCollabNotConfiguredError>()(
  "StoryCollabNotConfiguredError",
  { storyId: Schema.String },
) {}

export class StoryCollabNotFoundError extends Schema.TaggedError<StoryCollabNotFoundError>()(
  "StoryCollabNotFoundError",
  { storyId: Schema.String },
) {}

export class StoryCollabRejectedError extends Schema.TaggedError<StoryCollabRejectedError>()(
  "StoryCollabRejectedError",
  { storyId: Schema.String, status: Schema.Number },
) {}

export class StoryCollabDecodeError extends Schema.TaggedError<StoryCollabDecodeError>()(
  "StoryCollabDecodeError",
  { storyId: Schema.String },
) {}
