import { Schema } from "effect";

export const DM_MOVE_MESSAGES_MAX = 50;

export const DM_MOVE_TITLE_MAX_LENGTH = 60;

export const DM_MOVE_PREVIEW_TEXT_MAX = 280;

export const DmMovePreviewEntrySchema = Schema.Struct({
  messageId: Schema.String,
  authorMemberId: Schema.String,
  createdAt: Schema.Number,
  text: Schema.String,
});

export const DmMovePreviewSchema = Schema.Array(DmMovePreviewEntrySchema);

export type DmMovePreview = typeof DmMovePreviewSchema.Type;

export const DmSystemDataSchema = Schema.Struct({
  type: Schema.Literal("moveRequest"),
  moveRequestId: Schema.String,
  teamId: Schema.String,
  messageCount: Schema.Int,
});

export type DmSystemData = typeof DmSystemDataSchema.Type;

export const DmMoveLinkSystemDataSchema = Schema.Struct({
  type: Schema.Literal("moveLink"),
  moveRequestId: Schema.String,
  teamId: Schema.String,
  postId: Schema.String,
  messageCount: Schema.Int,
});

export type DmMoveLinkSystemData = typeof DmMoveLinkSystemDataSchema.Type;

export const DmAgentSystemDataSchema = Schema.Struct({
  type: Schema.Literal("agent"),
  turnId: Schema.String,
});

export type DmAgentSystemData = typeof DmAgentSystemDataSchema.Type;

export const DmAppSystemDataSchema = Schema.Struct({
  type: Schema.Literal("app"),
  appId: Schema.String,
  installId: Schema.String,
  invocationId: Schema.String,
});
