import { Schema } from "effect";

export class ChatScriptNotFoundError extends Schema.TaggedError<ChatScriptNotFoundError>()(
  "ChatScriptNotFoundError",
  { scriptId: Schema.String, available: Schema.Array(Schema.String) },
) {}

export class ReplayArgumentsError extends Schema.TaggedError<ReplayArgumentsError>()(
  "ReplayArgumentsError",
  { message: Schema.String },
) {}

export class WorkspaceNotSeededError extends Schema.TaggedError<WorkspaceNotSeededError>()(
  "WorkspaceNotSeededError",
  { email: Schema.String },
) {}

export class ReplayCircleConflictError extends Schema.TaggedError<ReplayCircleConflictError>()(
  "ReplayCircleConflictError",
  { slug: Schema.String, reason: Schema.Literal("exists", "not_a_replay") },
) {}
