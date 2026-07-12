import type { JSONContent } from "@tiptap/core";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { convertToMarkdown, convertToText } from "./posts";

const contentWithMentions: JSONContent = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        { type: "text", text: "Hey " },
        {
          type: "mention",
          attrs: { id: "member-1", text: "Austin Powers", itemType: "person" },
        },
        { type: "text", text: ", review " },
        {
          type: "mention",
          attrs: { id: "post-1", text: "Launch Plan", itemType: "post" },
        },
      ],
    },
  ],
};

describe("mention text conversion", () => {
  it("removes internal mention types from user-facing Markdown and text", async () => {
    await Effect.runPromise(
      Effect.gen(function* () {
        expect(yield* convertToMarkdown("comments", contentWithMentions)).toBe(
          "Hey @Austin Powers, review @Launch Plan",
        );
        expect(yield* convertToText("comments", contentWithMentions)).toBe(
          "Hey @Austin Powers, review @Launch Plan",
        );
      }),
    );
  });
});
