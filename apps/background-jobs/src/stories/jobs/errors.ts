import { Schema } from "effect";

export class StoryRoomJobTimeoutError extends Schema.TaggedError<StoryRoomJobTimeoutError>()(
  "StoryRoomJobTimeoutError",
  {
    job: Schema.Literal("assign", "detect"),
    organizationId: Schema.String,
    roomKey: Schema.String,
    budgetMs: Schema.Number,
  },
) {}
