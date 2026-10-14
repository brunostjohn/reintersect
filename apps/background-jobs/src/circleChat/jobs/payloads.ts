import { Schema } from "effect";

export const CirclePassPayload = Schema.Struct({
  teamId: Schema.String,
  deadlineAt: Schema.Number,
  restartKey: Schema.NullOr(Schema.String),
  more: Schema.Int,
  wait: Schema.Int,
});

export const RecheckPayload = Schema.Struct({
  teamId: Schema.String,
  placeRequestKey: Schema.String,
  messageIds: Schema.Array(Schema.String),
  wait: Schema.Int,
});

export const CardRefreshPayload = Schema.Struct({
  teamId: Schema.String,
  postId: Schema.String,
  deadlineAt: Schema.Number,
  restartKey: Schema.NullOr(Schema.String),
});
