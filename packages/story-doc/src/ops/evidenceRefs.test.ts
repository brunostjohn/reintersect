import type { StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { storyDoc } from "#testing/index";
import { referenceEvidenceRef } from "./evidenceRefs.ts";
import { nodeOf } from "./testFixtures.ts";

const referenceBlock = (blockId: string, identifier: string): StoryNodeJson => ({
  type: "referenceBlock",
  attrs: {
    blockId,
    provider: "reintersect",
    identifier,
    url: `https://app.reintersect.com/reference/${identifier}`,
    title: null,
  },
});

const evidenceOf = (identifier: string) =>
  referenceEvidenceRef(nodeOf(storyDoc("T", referenceBlock("rb1", identifier)), "rb1"));

describe("referenceEvidenceRef", () => {
  it("names the evidence a reference to deletable content points at", () => {
    expect(evidenceOf("post:post_1")).toStrictEqual(
      Option.some({ kind: "conversation", id: "post_1" }),
    );
    expect(evidenceOf("agent:chat_1")).toStrictEqual(
      Option.some({ kind: "agentChat", id: "chat_1" }),
    );
  });

  it.each(["story:story_1", "person:member_1", "circle:eng"])(
    "names no evidence for %s, which a deletion purge never removes",
    (identifier) => {
      expect(evidenceOf(identifier)).toStrictEqual(Option.none());
    },
  );
});
