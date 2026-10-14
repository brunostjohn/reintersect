import { Schema } from "effect";
import { TeamKindSchema } from "#schema/circleChat";

export const CircleChatUnavailableReason = Schema.Literal("disabled", "posts", "connected");

export type CircleChatUnavailableReason = typeof CircleChatUnavailableReason.Type;

export class CircleChatUnavailableError extends Schema.TaggedError<CircleChatUnavailableError>()(
  "CircleChatUnavailableError",
  {
    teamId: Schema.String,
    reason: CircleChatUnavailableReason,
    message: Schema.String,
  },
) {}

export class CircleKindLockedByConnectionError extends Schema.TaggedError<CircleKindLockedByConnectionError>()(
  "CircleKindLockedByConnectionError",
  {
    teamId: Schema.String,
    requiredKind: TeamKindSchema,
    message: Schema.String,
  },
) {}
