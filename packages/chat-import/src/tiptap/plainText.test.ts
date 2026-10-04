import { describe, expect, it } from "@effect/vitest";
import {
  paragraphNode,
  personMentionNode,
  reintersectMentionNode,
} from "@reintersect/tiptap/isomorphic";
import { blocksPlainText } from "./plainText.ts";

describe("blocksPlainText", () => {
  it("renders a Reintersect mention like a person mention", () => {
    const paragraph = paragraphNode([
      reintersectMentionNode(),
      { type: "text", text: " and " },
      personMentionNode("member-1", "Ada"),
    ]);

    expect(blocksPlainText([paragraph])).toBe("@Reintersect and @Ada");
  });
});
