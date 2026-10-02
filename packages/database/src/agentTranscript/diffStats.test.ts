import { describe, expect, it } from "vitest";
import {
  contentLines,
  diffLineStats,
  replacementStats,
  structuredPatchStats,
} from "./diffStats.ts";

describe("diff stats", () => {
  it("drops only the empty line a trailing newline leaves", () => {
    expect(contentLines("alpha\n")).toStrictEqual(["alpha"]);
    expect(contentLines("alpha\n\n")).toStrictEqual(["alpha", ""]);
    expect(contentLines("")).toStrictEqual([]);
  });

  it("counts added and removed lines, ignoring context and hunk headers", () => {
    expect(diffLineStats(["@@", " keep", "-old", "+new", "+more"])).toStrictEqual({
      additions: 2,
      deletions: 1,
    });
  });

  it("counts across every hunk of a structured patch", () => {
    expect(
      structuredPatchStats([
        { oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, lines: ["-alpha", "+beta"] },
        { oldStart: 9, oldLines: 1, newStart: 9, newLines: 2, lines: [" x", "+y"] },
      ]),
    ).toStrictEqual({ additions: 2, deletions: 1 });
  });

  it("counts a replacement as its old lines removed and its new lines added", () => {
    expect(
      replacementStats("const retries = 3;", "const retries = 5;\nconst jitter = 0.2;\n"),
    ).toStrictEqual({ additions: 2, deletions: 1 });
  });
});
