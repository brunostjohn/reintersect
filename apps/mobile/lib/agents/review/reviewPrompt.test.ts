/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { ReviewComment } from "./types";
import { commentFileLabel, lineLabel, reviewCommentBlocks } from "./reviewPrompt";

const comment = (overrides: Partial<ReviewComment> = {}): ReviewComment => ({
  id: "c1",
  conversationId: "conv",
  path: "src/app.ts",
  side: "additions",
  startLine: 4,
  endLine: 4,
  excerpt: ["const two = 22;"],
  body: "Why 22?\nKeep it 2.",
  ...overrides,
});

it("labels a line by side and range", () => {
  expect(lineLabel({ side: "additions", startLine: 4, endLine: 4 })).toBe("R4");
  expect(lineLabel({ side: "deletions", startLine: 4, endLine: 6 })).toBe("L4–L6");
  expect(commentFileLabel(comment())).toBe("app.ts:R4");
});

it("appends a heading and one paragraph per comment", () => {
  const blocks = reviewCommentBlocks([comment(), comment({ id: "c2", side: "deletions" })]);

  expect(blocks).toHaveLength(3);
  expect(blocks[1]).toEqual({
    type: "paragraph",
    content: [
      { type: "text", text: "src/app.ts:4" },
      { type: "hardBreak" },
      { type: "text", text: "> const two = 22;" },
      { type: "hardBreak" },
      { type: "text", text: "Why 22?" },
      { type: "hardBreak" },
      { type: "text", text: "Keep it 2." },
    ],
  });
  expect(JSON.stringify(blocks[2])).toContain("removed lines");
});

it("adds nothing without comments", () => {
  expect(reviewCommentBlocks([])).toEqual([]);
});
