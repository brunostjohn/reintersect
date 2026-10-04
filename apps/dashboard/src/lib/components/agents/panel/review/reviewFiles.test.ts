import { describe, expect, it } from "vitest";
import {
  filterReviewFiles,
  flattenReviewTree,
  lineText,
  parseReviewPatch,
  rangeExcerpt,
  reviewFilesFromSummaries,
  reviewTotals,
  reviewTree,
  treeFileOrder,
} from "./reviewFiles";
import { REVIEW_STORY_PATCH, storyFileSummary, storyPatchSections } from "./reviewStoryFixtures";

const SECTIONS = storyPatchSections(REVIEW_STORY_PATCH);
const SUMMARIES = SECTIONS.map(storyFileSummary);
const storyFiles = () => reviewFilesFromSummaries(SUMMARIES, []);

describe("reviewFilesFromSummaries", () => {
  it("keeps the files whose diff did not change, so their views stay put", () => {
    const first = storyFiles();
    const [edited, ...rest] = SUMMARIES;

    if (edited === undefined) throw new Error("missing fixture");

    const second = reviewFilesFromSummaries([{ ...edited, hash: "edited" }, ...rest], first);

    expect(second[0]).not.toBe(first[0]);
    expect(second.slice(1)).toStrictEqual(first.slice(1));
    expect(second.slice(1).every((file, index) => file === first[index + 1])).toBe(true);
    expect(first[0]).not.toHaveProperty("previousPath");
    expect(reviewTotals(first)).toStrictEqual({ files: 5, additions: 38, deletions: 3 });
  });
});

describe("reviewTree", () => {
  it("folds single-child folders into one row and lists folders before files", () => {
    const tree = reviewTree(storyFiles());

    expect(tree.map((node) => [node.kind, node.name])).toStrictEqual([
      ["directory", "apps/background-jobs/src/ai/compaction"],
      ["directory", "docs/packages"],
      ["directory", "packages/effect/src/ai/adapters/claudeCode"],
    ]);
    expect(treeFileOrder(tree).map(({ path }) => path.split("/").at(-1))).toStrictEqual([
      "summarize.test.ts",
      "effect.mdx",
      "index.ts",
      "legacyHeaders.ts",
      "providerOptions.ts",
    ]);
  });

  it("filters by any part of the path, ignoring case", () => {
    const files = storyFiles();

    expect(filterReviewFiles(files, " CLAUDECODE/index").map(({ path }) => path)).toStrictEqual([
      "packages/effect/src/ai/adapters/claudeCode/index.ts",
    ]);
    expect(filterReviewFiles(files, "")).toBe(files);
  });
});

describe("flattenReviewTree", () => {
  it("lists rows with their depth and hides the insides of closed folders", () => {
    const tree = reviewTree(storyFiles());
    const open = flattenReviewTree(tree, new Set());
    const closed = flattenReviewTree(tree, new Set(["docs/packages"]));

    expect(open.map(({ depth, node }) => [depth, node.name])).toStrictEqual([
      [0, "apps/background-jobs/src/ai/compaction"],
      [1, "summarize.test.ts"],
      [0, "docs/packages"],
      [1, "effect.mdx"],
      [0, "packages/effect/src/ai/adapters/claudeCode"],
      [1, "index.ts"],
      [1, "legacyHeaders.ts"],
      [1, "providerOptions.ts"],
    ]);
    expect(closed.map(({ node }) => node.name)).not.toContain("effect.mdx");
    expect(new Set(open.map(({ key }) => key)).size).toBe(open.length);
  });
});

describe("lineText", () => {
  it("finds the text of a numbered line in a partial diff on either side", () => {
    const summarize = parseReviewPatch(SECTIONS[0] ?? "", "story:summarize");
    const adapter = parseReviewPatch(SECTIONS[2] ?? "", "story:adapter");

    if (summarize === undefined || adapter === undefined) throw new Error("missing fixture");

    expect(lineText(summarize, "additions", 3)).toBe(
      'import { ModelProvider } from "@reintersect/database";',
    );
    expect(lineText(summarize, "additions", 30)).toBeUndefined();
    expect(lineText(adapter, "deletions", 7)).toBe('    reasoning: request.reasoning ?? "medium",');
    expect(rangeExcerpt(adapter, { side: "additions", startLine: 8, endLine: 9 })).toStrictEqual([
      "    reasoning: request.reasoning,",
      "    maxTokens: request.maxTokens,",
    ]);
  });
});
