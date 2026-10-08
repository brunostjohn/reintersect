/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { Option } from "effect";
import { diffLineTarget, hunkGap, parseReviewPatch, rangeExcerpt } from "./reviewPatch";

const PATCH = [
  "diff --git a/src/app.ts b/src/app.ts",
  "index 1111111..2222222 100644",
  "--- a/src/app.ts",
  "+++ b/src/app.ts",
  "@@ -3,4 +3,5 @@ export const app = () => {",
  " const one = 1;",
  "-const two = 2;",
  "+const two = 22;",
  "+const three = 3;",
  " const four = 4;",
  " ",
  "@@ -20,2 +21,2 @@",
  "-old",
  "+new",
  " tail",
  "\\ No newline at end of file",
  "",
].join("\n");

const parsed = Option.getOrThrow(parseReviewPatch(PATCH));

it("reads hunks with old and new line numbers", () => {
  expect(parsed.hunks).toHaveLength(2);
  expect(
    parsed.hunks[0]?.lines.map(({ kind, oldLine, newLine }) => [kind, oldLine, newLine]),
  ).toEqual([
    ["context", 3, 3],
    ["deletion", 4, undefined],
    ["addition", undefined, 4],
    ["addition", undefined, 5],
    ["context", 5, 6],
    ["context", 6, 7],
  ]);
  expect(parsed.hunks[1]?.lines.map(({ text }) => text)).toEqual(["old", "new", "tail"]);
});

it("counts the unmodified lines before each hunk", () => {
  expect(hunkGap(parsed.hunks, 0)).toBe(2);
  expect(hunkGap(parsed.hunks, 1)).toBe(13);
});

it("targets deletions on the old side and everything else on the new side", () => {
  const [context, deletion, addition] = parsed.hunks[0]?.lines ?? [];

  expect(context && diffLineTarget(context)).toEqual({ side: "additions", lineNumber: 3 });
  expect(deletion && diffLineTarget(deletion)).toEqual({ side: "deletions", lineNumber: 4 });
  expect(addition && diffLineTarget(addition)).toEqual({ side: "additions", lineNumber: 4 });
});

it("quotes the lines a comment covers on its side", () => {
  expect(rangeExcerpt(parsed, { side: "additions", startLine: 4, endLine: 5 })).toEqual([
    "const two = 22;",
    "const three = 3;",
  ]);
  expect(rangeExcerpt(parsed, { side: "deletions", startLine: 4, endLine: 4 })).toEqual([
    "const two = 2;",
  ]);
});

it("treats a patch without hunks as empty and a broken header as unreadable", () => {
  expect(
    Option.getOrThrow(parseReviewPatch("diff --git a/x b/x\nBinary files differ")).hunks,
  ).toEqual([]);
  expect(Option.isNone(parseReviewPatch("@@ broken @@\n+x"))).toBe(true);
});

it("reads a new file whose old side is empty", () => {
  const added = Option.getOrThrow(parseReviewPatch("@@ -0,0 +1,2 @@\n+a\n+b\n"));

  expect(added.hunks[0]?.lines.map(({ newLine }) => newLine)).toEqual([1, 2]);
  expect(hunkGap(added.hunks, 0)).toBe(0);
});
