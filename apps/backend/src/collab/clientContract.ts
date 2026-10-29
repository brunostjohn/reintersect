import { Schema } from "effect";
import {
  STORY_COLLAB_EPOCH_CLOSE_CODE,
  STORY_COLLAB_MOVED_CLOSE_CODE,
  STORY_COLLAB_REVOKED_CLOSE_CODE,
} from "#collab/config";

export const STORY_VIEW_STALE_REASON = "story-view-stale";

export const StoryRoomReasonSchema = Schema.Literal("moved", "epoch", "revoked");

export type StoryRoomReason = typeof StoryRoomReasonSchema.Type;

export const StoryRoomMessageSchema = Schema.Struct({
  type: Schema.Literal("story.room"),
  reason: StoryRoomReasonSchema,
});

export type StoryRoomMessage = typeof StoryRoomMessageSchema.Type;

export const StoryRoomMessageJsonSchema = Schema.parseJson(StoryRoomMessageSchema);

export const STORY_ROOM_CLOSE_CODES = {
  moved: STORY_COLLAB_MOVED_CLOSE_CODE,
  epoch: STORY_COLLAB_EPOCH_CLOSE_CODE,
  revoked: STORY_COLLAB_REVOKED_CLOSE_CODE,
} as const satisfies Record<StoryRoomReason, number>;
