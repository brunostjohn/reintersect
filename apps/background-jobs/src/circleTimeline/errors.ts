import { Schema } from "effect";

export class CircleTimelineTeamNotFoundError extends Schema.TaggedError<CircleTimelineTeamNotFoundError>()(
  "CircleTimelineTeamNotFoundError",
  { teamId: Schema.String },
) {}

export class CircleTimelinePostNotFoundError extends Schema.TaggedError<CircleTimelinePostNotFoundError>()(
  "CircleTimelinePostNotFoundError",
  { postId: Schema.String },
) {}

export class CircleTimelineReplyNotFoundError extends Schema.TaggedError<CircleTimelineReplyNotFoundError>()(
  "CircleTimelineReplyNotFoundError",
  { commentId: Schema.String },
) {}

export class CircleTimelineInvalidReplyTargetError extends Schema.TaggedError<CircleTimelineInvalidReplyTargetError>()(
  "CircleTimelineInvalidReplyTargetError",
  { repliesToId: Schema.String },
) {}

export class CircleTimelineInvalidEventIdError extends Schema.TaggedError<CircleTimelineInvalidEventIdError>()(
  "CircleTimelineInvalidEventIdError",
  { eventId: Schema.String },
) {}
