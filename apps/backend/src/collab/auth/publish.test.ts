import { describe, expect, it } from "@effect/vitest";
import { Either, Schema } from "effect";
import {
  STORY_ACCESS_CHANNEL,
  type StoryAccessChange,
  StoryAccessChangeJsonSchema,
} from "#collab/auth/publish";

const CHANGES: ReadonlyArray<StoryAccessChange> = [
  { _tag: "member", memberId: "member1" },
  { _tag: "team", teamId: "team1" },
  { _tag: "agentChat", agentConversationId: "chat1" },
  { _tag: "story", storyId: "story1" },
];

describe("StoryAccessChange", () => {
  it("publishes on the collab access channel", () => {
    expect(STORY_ACCESS_CHANNEL).toBe("reintersect::collab::access");
  });

  it("round-trips every change through its wire JSON", () => {
    for (const change of CHANGES) {
      const wire = Schema.encodeSync(StoryAccessChangeJsonSchema)(change);

      expect(JSON.parse(wire)).toStrictEqual(change);
      expect(Schema.decodeSync(StoryAccessChangeJsonSchema)(wire)).toStrictEqual(change);
    }
  });

  it("rejects malformed, unknown and empty changes", () => {
    const decode = Schema.decodeEither(StoryAccessChangeJsonSchema);

    expect(Either.isLeft(decode("not json"))).toBe(true);
    expect(Either.isLeft(decode(JSON.stringify({ _tag: "circle", teamId: "team1" })))).toBe(true);
    expect(Either.isLeft(decode(JSON.stringify({ _tag: "member" })))).toBe(true);
    expect(Either.isLeft(decode(JSON.stringify({ _tag: "story", storyId: "" })))).toBe(true);
    expect(Either.isLeft(decode(JSON.stringify({ _tag: "team", memberId: "member1" })))).toBe(true);
  });
});
