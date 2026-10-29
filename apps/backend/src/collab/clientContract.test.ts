import { describe, expect, it } from "@effect/vitest";
import { Option, Schema } from "effect";
import { STORY_ROOM_CLOSE_CODES, StoryRoomMessageJsonSchema } from "#collab/clientContract";
import {
  STORY_COLLAB_EPOCH_CLOSE_CODE,
  STORY_COLLAB_MOVED_CLOSE_CODE,
  STORY_COLLAB_REVOKED_CLOSE_CODE,
} from "#collab/config";

describe("StoryRoomMessage", () => {
  it("encodes the stateless story.room message for every reason", () => {
    for (const reason of ["moved", "epoch", "revoked"] as const) {
      const wire = Schema.encodeSync(StoryRoomMessageJsonSchema)({ type: "story.room", reason });

      expect(JSON.parse(wire)).toStrictEqual({ type: "story.room", reason });
    }
  });

  it("refuses any other stateless payload", () => {
    expect(
      Option.isNone(
        Schema.decodeOption(StoryRoomMessageJsonSchema)(
          JSON.stringify({ type: "story.room", reason: "kicked" }),
        ),
      ),
    ).toBe(true);
    expect(
      Option.isNone(
        Schema.decodeOption(StoryRoomMessageJsonSchema)(
          JSON.stringify({ type: "story.other", reason: "moved" }),
        ),
      ),
    ).toBe(true);
  });
});

describe("STORY_ROOM_CLOSE_CODES", () => {
  it("closes each story.room reason with its own code", () => {
    expect(STORY_ROOM_CLOSE_CODES).toStrictEqual({
      moved: STORY_COLLAB_MOVED_CLOSE_CODE,
      epoch: STORY_COLLAB_EPOCH_CLOSE_CODE,
      revoked: STORY_COLLAB_REVOKED_CLOSE_CODE,
    });
    expect(new Set(Object.values(STORY_ROOM_CLOSE_CODES)).size).toBe(3);
  });
});
