import { AppConversationBaselineSchema } from "@reintersect/effect/services/appConversationSchemas";
import { Schema } from "effect";

export const AppMessageFiledChangeSchema = Schema.Struct({
  messageId: Schema.String,
  fromPostId: Schema.NullOr(Schema.String),
  toPostId: Schema.NullOr(Schema.String),
});

export const AppMessageFiledPayloadSchema = Schema.Struct({
  teamId: Schema.String,
  filing: Schema.Literal("machine", "explicit", "corrected"),
  changes: Schema.Array(AppMessageFiledChangeSchema),
});

export type AppMessageFiledPayload = typeof AppMessageFiledPayloadSchema.Type;

export const AppConversationUpdatedPayloadSchema = Schema.Struct({
  teamId: Schema.String,
  postId: Schema.String,
  baseline: AppConversationBaselineSchema,
});

export type AppConversationUpdatedPayload = typeof AppConversationUpdatedPayloadSchema.Type;

export const AppConversationAgreedPayloadSchema = Schema.Struct({
  teamId: Schema.String,
  postId: Schema.String,
  statement: Schema.String,
  sourceMessageIds: Schema.Array(Schema.String),
  source: Schema.Literal("machine", "person"),
  revision: Schema.Number,
});

export type AppConversationAgreedPayload = typeof AppConversationAgreedPayloadSchema.Type;
