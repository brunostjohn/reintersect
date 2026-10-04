import type { ReviewComment } from "./types.ts";
import { describe, expect, it } from "vitest";
import { lineLabel, reviewCommentBlocks, withReviewComments } from "./reviewPrompt";

const comment = (overrides: Partial<ReviewComment> = {}): ReviewComment => ({
  id: "comment-1",
  conversationId: "conversation-1",
  path: "apps/api/src/handler.ts",
  side: "additions",
  startLine: 10,
  endLine: 10,
  excerpt: ["const retries = 3;"],
  body: "Read this from config.",
  ...overrides,
});

const text = (value: string) => ({ type: "text", text: value });

const BREAK = { type: "hardBreak" };

describe("lineLabel", () => {
  it("names the new side R and the old side L, with a range when it spans lines", () => {
    expect(lineLabel(comment())).toBe("R10");
    expect(lineLabel(comment({ side: "deletions", startLine: 4, endLine: 7 }))).toBe("L4–L7");
  });
});

describe("reviewCommentBlocks", () => {
  it("writes one paragraph per comment with its location, quoted code and body", () => {
    expect(
      reviewCommentBlocks([
        comment(),
        comment({
          id: "comment-2",
          side: "deletions",
          startLine: 2,
          endLine: 3,
          excerpt: ["a", "b"],
          body: "Why remove these?\nThey guard the retry.",
        }),
      ]),
    ).toStrictEqual([
      { type: "paragraph", content: [text("Review comments:")] },
      {
        type: "paragraph",
        content: [
          text("apps/api/src/handler.ts:10"),
          BREAK,
          text("> const retries = 3;"),
          BREAK,
          text("Read this from config."),
        ],
      },
      {
        type: "paragraph",
        content: [
          text(
            "apps/api/src/handler.ts:2-3 (removed lines, numbered as they were before the change)",
          ),
          BREAK,
          text("> a"),
          BREAK,
          text("> b"),
          BREAK,
          text("Why remove these?"),
          BREAK,
          text("They guard the retry."),
        ],
      },
    ]);
  });

  it("leaves the message untouched without comments and appends them after the text", () => {
    const content = { type: "doc", content: [{ type: "paragraph", content: [text("Fix these")] }] };

    expect(withReviewComments(content, [])).toBe(content);
    expect(withReviewComments(content, [comment()]).content?.map(({ type }) => type)).toStrictEqual(
      ["paragraph", "paragraph", "paragraph"],
    );
    expect(reviewCommentBlocks([comment()])[0]).toStrictEqual({
      type: "paragraph",
      content: [text("Review comment:")],
    });
  });
});
