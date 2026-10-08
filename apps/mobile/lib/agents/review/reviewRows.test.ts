/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { ReviewComment, ReviewFile, ReviewPatch } from "./types";
import { Option } from "effect";
import { REVIEW_FIXTURE_PATCHES } from "./reviewFixtures";
import { parseReviewPatch } from "./reviewPatch";
import { reviewRows } from "./reviewRows";

const PATH = "docs/packages/effect.mdx";

const file: ReviewFile = {
  path: PATH,
  status: "modified",
  additions: 2,
  deletions: 1,
  binary: false,
  lines: 7,
  bytes: 100,
  hash: "h",
};

const ready: ReviewPatch = {
  kind: "ready",
  patch: Option.getOrThrow(parseReviewPatch(REVIEW_FIXTURE_PATCHES[PATH] ?? "")),
};

const comment: ReviewComment = {
  id: "c1",
  conversationId: "conv",
  path: PATH,
  side: "additions",
  startLine: 7,
  endLine: 7,
  excerpt: [],
  body: "Say which request.",
};

it("lays out a header, gaps, lines and the comment under its line", () => {
  const rows = reviewRows({
    files: [file],
    patchOf: () => ready,
    collapsed: new Set(),
    drafts: [{ key: "d1", path: PATH, side: "deletions", startLine: 7, endLine: 7 }],
    comments: [comment],
  });

  expect(rows.map((row) => row.type)).toEqual([
    "file",
    "gap",
    "line",
    "line",
    "line",
    "line",
    "annotation",
    "line",
    "annotation",
    "gap",
    "line",
    "line",
    "line",
    "line",
  ]);
  expect(rows[1]?.type === "gap" && rows[1].count).toBe(3);
  expect(rows[6]?.type === "annotation" && rows[6].annotation.kind).toBe("draft");
  expect(rows[8]?.type === "annotation" && rows[8].annotation.kind).toBe("comment");
});

it("shows only the header for a collapsed or unloaded file", () => {
  const collapsed = reviewRows({
    files: [file],
    patchOf: () => ready,
    collapsed: new Set([PATH]),
    drafts: [],
    comments: [],
  });
  const loading = reviewRows({
    files: [file],
    patchOf: () => ({ kind: "loading" }),
    collapsed: new Set(),
    drafts: [],
    comments: [],
  });

  expect(collapsed.map((row) => row.type)).toEqual(["file"]);
  expect(loading).toEqual([
    { type: "file", key: `file:${PATH}`, file, patch: { kind: "loading" }, collapsed: true },
  ]);
});
