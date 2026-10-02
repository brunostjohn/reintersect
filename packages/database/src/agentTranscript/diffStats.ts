import { Array, Schema } from "effect";

export const StructuredPatchHunk = Schema.Struct({
  oldStart: Schema.Number,
  oldLines: Schema.Number,
  newStart: Schema.Number,
  newLines: Schema.Number,
  lines: Schema.Array(Schema.String),
});

export type StructuredPatchHunk = typeof StructuredPatchHunk.Type;

const countPrefixed = (lines: ReadonlyArray<string>, marker: "+" | "-") =>
  Array.filter(lines, (line) => line.startsWith(marker)).length;

export const contentLines = (content: string) => {
  const lines = content.split("\n");

  return lines.at(-1) === "" ? lines.slice(0, -1) : lines;
};

export const diffLineStats = (lines: ReadonlyArray<string>) => ({
  additions: countPrefixed(lines, "+"),
  deletions: countPrefixed(lines, "-"),
});

export const structuredPatchStats = (hunks: ReadonlyArray<StructuredPatchHunk>) =>
  diffLineStats(Array.flatMap(hunks, ({ lines }) => lines));

export const replacementStats = (before: string, after: string) => ({
  additions: contentLines(after).length,
  deletions: contentLines(before).length,
});
