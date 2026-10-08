/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { CodingReviewFileSummary } from "@reintersect/effect/codingReview";
import {
  filterReviewFiles,
  flattenReviewTree,
  reviewFilesFromSummaries,
  reviewTotals,
  reviewTree,
  treeFileOrder,
} from "./reviewFiles";

const summary = (path: string, hash = "h1"): CodingReviewFileSummary => ({
  path,
  previousPath: null,
  status: "modified",
  binary: false,
  additions: 2,
  deletions: 1,
  lines: 3,
  bytes: 100,
  hash,
});

const files = reviewFilesFromSummaries(
  [
    summary("src/lib/review/files.ts"),
    summary("src/lib/review/patch.ts"),
    summary("README.md"),
    summary("src/app.ts"),
  ],
  [],
);

it("keeps an unchanged file object so the list keeps its identity", () => {
  const next = reviewFilesFromSummaries([summary("README.md"), summary("src/app.ts", "h2")], files);

  expect(next[0]).toBe(files[2]);
  expect(next[1]).not.toBe(files[3]);
});

it("drops a null previous path", () => {
  expect("previousPath" in (files[0] ?? {})).toBe(false);
});

it("orders folders first and folds single-child folders", () => {
  const tree = reviewTree(files);

  expect(tree.map(({ name }) => name)).toEqual(["src", "README.md"]);
  expect(treeFileOrder(tree).map(({ path }) => path)).toEqual([
    "src/lib/review/files.ts",
    "src/lib/review/patch.ts",
    "src/app.ts",
    "README.md",
  ]);

  const rows = flattenReviewTree(tree, new Set());

  expect(rows.map(({ node, depth }) => [node.name, depth])).toEqual([
    ["src", 0],
    ["lib/review", 1],
    ["files.ts", 2],
    ["patch.ts", 2],
    ["app.ts", 1],
    ["README.md", 0],
  ]);
  expect(flattenReviewTree(tree, new Set(["src"])).map(({ node }) => node.name)).toEqual([
    "src",
    "README.md",
  ]);
});

it("filters by path and totals the lines", () => {
  expect(filterReviewFiles(files, " REVIEW ").map(({ path }) => path)).toEqual([
    "src/lib/review/files.ts",
    "src/lib/review/patch.ts",
  ]);
  expect(reviewTotals(files)).toEqual({ files: 4, additions: 8, deletions: 4 });
});
