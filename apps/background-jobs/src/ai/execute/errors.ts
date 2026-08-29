import { Schema } from "effect";

export class ExecuteBriefUnavailableError extends Schema.TaggedError<ExecuteBriefUnavailableError>()(
  "ExecuteBriefUnavailableError",
  {
    conversationId: Schema.String,
    postId: Schema.String,
    reason: Schema.Literal("post-missing", "access-revoked"),
  },
) {}
