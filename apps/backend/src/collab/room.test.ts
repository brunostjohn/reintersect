import { describe, expect, it } from "@effect/vitest";
import { circleStoryGate, memberStoryGate, pairStoryGate } from "@reintersect/effect/schema";
import { Either, Schema } from "effect";
import { encodeStoryRoom, StoryRoomSchema, signatureHash } from "#collab/room";

const ROOM = { storyId: "stry4k2m9x7", sigHash: "Abc_def-0123456789xyzQ", epoch: 7 };

const ROOM_NAME = "story/stry4k2m9x7/v/Abc_def-0123456789xyzQ@7";

const decodeRoom = Schema.decodeUnknownEither(StoryRoomSchema);

const SALT = "salt-one";

const GATES = [circleStoryGate("team1"), memberStoryGate("mem1"), pairStoryGate("mem2", "mem1")];

describe("story room names", () => {
  it("round-trips through the schema and the encoder", () => {
    expect(encodeStoryRoom(ROOM)).toBe(ROOM_NAME);
    expect(Either.getOrThrow(decodeRoom(ROOM_NAME))).toEqual(ROOM);
    expect(Schema.encodeSync(StoryRoomSchema)(ROOM)).toBe(ROOM_NAME);
  });

  it("rejects core document names", () => {
    expect(Either.isLeft(decodeRoom("story-core/stry4k2m9x7"))).toBe(true);
    expect(Either.isLeft(decodeRoom("story-core/stry4k2m9x7/v/abc@1"))).toBe(true);
  });

  it.each([
    "story/stry4k2m9x7/v/abc@0",
    "story/stry4k2m9x7/v/abc@-1",
    "story/stry4k2m9x7/v/abc@1.5",
    "story/stry4k2m9x7/v/abc@01",
    "story/stry4k2m9x7/v/abc@1e3",
    "story/stry4k2m9x7/v/abc@",
    "story/stry4k2m9x7/v/abc@99999999999999999999",
  ])("rejects the epoch in %s", (name) => {
    expect(Either.isLeft(decodeRoom(name))).toBe(true);
  });

  it.each([
    "story/stry4k2m9x7/v/abc@1/extra",
    "story/stry4k2m9x7/extra/v/abc@1",
    "story/stry/4k2m9x7/v/abc@1",
    "/story/stry4k2m9x7/v/abc@1",
    "story/stry4k2m9x7/v/ab.c@1",
    "story//v/abc@1",
    "story/stry4k2m9x7/v/@1",
    "story/stry4k2m9x7/v/abc@1@2",
  ])("rejects the malformed name %s", (name) => {
    expect(Either.isLeft(decodeRoom(name))).toBe(true);
  });

  it("refuses to encode invalid parts", () => {
    expect(() => Schema.encodeSync(StoryRoomSchema)({ ...ROOM, epoch: 0 })).toThrow();
    expect(() => Schema.encodeSync(StoryRoomSchema)({ ...ROOM, storyId: "a/b" })).toThrow();
  });
});

describe("signatureHash", () => {
  it("is a fixed-length base64url string", () => {
    const hash = signatureHash({ salt: SALT, gates: GATES });

    expect(hash).toHaveLength(22);
    expect(hash).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it("ignores gate order and duplicates", () => {
    const hash = signatureHash({ salt: SALT, gates: GATES });

    expect(signatureHash({ salt: SALT, gates: [...GATES].reverse() })).toBe(hash);
    expect(signatureHash({ salt: SALT, gates: [GATES[1], GATES[2], GATES[0], GATES[1]] })).toBe(
      hash,
    );
  });

  it("changes with the salt and the gate set", () => {
    const hash = signatureHash({ salt: SALT, gates: GATES });

    expect(signatureHash({ salt: "salt-two", gates: GATES })).not.toBe(hash);
    expect(signatureHash({ salt: SALT, gates: GATES.slice(1) })).not.toBe(hash);
    expect(signatureHash({ salt: SALT, gates: [] })).not.toBe(hash);
  });
});
