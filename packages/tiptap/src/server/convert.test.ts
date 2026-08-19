import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { convertToMarkdown, convertToPlainText } from "./convert";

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

const structuredContent: JSONContent = {
  type: "doc",
  content: [
    {
      type: "heading",
      attrs: { level: 2 },
      content: [{ type: "text", text: "Rollout" }],
    },
    {
      type: "paragraph",
      content: [
        { type: "text", marks: [{ type: "bold" }], text: "Ada" },
        { type: "text", text: " owns the rollout." },
      ],
    },
    {
      type: "paragraph",
      content: [{ type: "text", text: "Alerts page the on-call." }],
    },
  ],
};

const decisionContent: JSONContent = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [{ type: "text", text: "We alert on replica lag." }],
    },
    {
      type: "details",
      attrs: { open: false },
      content: [
        { type: "detailsSummary", content: [{ type: "text", text: "Context" }] },
        {
          type: "detailsContent",
          content: [
            {
              type: "bulletList",
              content: [
                {
                  type: "listItem",
                  content: [
                    {
                      type: "paragraph",
                      content: [
                        { type: "text", marks: [{ type: "bold" }], text: "Rejected" },
                        { type: "text", text: " rely on customer reports." },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
  ],
};

describe("convertToMarkdown", () => {
  it.effect("renders mentions as plain @-text", () =>
    Effect.gen(function* () {
      expect(yield* convertToMarkdown("comments", contentWithMentions)).toBe(
        "Hey @Austin Powers, review @Launch Plan",
      );
    }),
  );

  it.effect("keeps document structure as markdown", () =>
    Effect.gen(function* () {
      const markdown = yield* convertToMarkdown("posts", structuredContent);

      expect(markdown).toContain("## Rollout");
      expect(markdown).toContain("**Ada** owns the rollout.");
    }),
  );
});

describe("convertToPlainText", () => {
  it.effect("renders mentions as plain @-text", () =>
    Effect.gen(function* () {
      expect(yield* convertToPlainText("comments", contentWithMentions)).toBe(
        "Hey @Austin Powers, review @Launch Plan",
      );
    }),
  );

  it.effect("separates blocks with a single blank line", () =>
    Effect.gen(function* () {
      expect(yield* convertToPlainText("posts", structuredContent)).toBe(
        "Rollout\n\nAda owns the rollout.\n\nAlerts page the on-call.",
      );
    }),
  );

  it.effect("collapses the separator runs produced by nested wrapper blocks", () =>
    Effect.gen(function* () {
      expect(yield* convertToPlainText("decisions", decisionContent)).toBe(
        "We alert on replica lag.\n\nContext\n\nRejected rely on customer reports.",
      );
    }),
  );
});
