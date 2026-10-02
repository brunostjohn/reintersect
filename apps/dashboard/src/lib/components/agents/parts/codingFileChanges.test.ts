import type { CodingToolPart } from "./codingActivity";
import type { AllParts, ChainPart } from "./types";
import { describe, expect, it } from "vitest";
import { previewOf } from "./chainPreviewFixtures";
import { getCodingToolPart, getFileChangeOutput } from "./codingActivity";
import { fileChangeHasHunks, fileChangePatch } from "./codingFileChanges";

const codingPart = (value: unknown) => {
  const resolved = getCodingToolPart(value as AllParts);

  if (!resolved) throw new Error("expected a coding tool part");

  return resolved;
};

const codingPreview = (value: CodingToolPart) =>
  codingPart(previewOf(value as unknown as ChainPart));

const HUNK_PATCH =
  "diff --git a/src/a.ts b/src/a.ts\n--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1 +1 @@\n-a\n+b";

const RENAME_PATCH = "diff --git a/src/a.ts b/src/b.ts\nsimilarity index 100%";

const fileEdit = (changes: ReadonlyArray<Record<string, unknown>>) =>
  codingPart({
    type: "tool-EditFile",
    state: "output-available",
    toolCallId: "edit",
    output: { summary: "Edited files", changes },
  });

describe("file change previews", () => {
  it("reads hunks from the patch or the preview flag", () => {
    const full = fileEdit([
      {
        path: "src/a.ts",
        status: "modified",
        patch: HUNK_PATCH,
        binary: false,
        additions: 1,
        deletions: 1,
      },
      {
        path: "src/b.ts",
        previousPath: "src/a.ts",
        status: "renamed",
        patch: RENAME_PATCH,
        binary: false,
        additions: 0,
        deletions: 0,
      },
    ]);
    const fullChanges = getFileChangeOutput(full)?.changes ?? [];
    const previewChanges = getFileChangeOutput(codingPreview(full))?.changes ?? [];

    expect(fullChanges.map(fileChangeHasHunks)).toEqual([true, false]);
    expect(previewChanges.map(fileChangeHasHunks)).toEqual([true, false]);
    expect(previewChanges.some((change) => "patch" in change)).toBe(false);
  });

  it("takes a previewed change's patch from the matching detail change", () => {
    const detail = fileEdit([
      {
        path: "src/seen.ts",
        status: "modified",
        patch: "seen",
        binary: false,
        additions: 1,
        deletions: 0,
      },
      {
        path: "src/a.ts",
        status: "modified",
        patch: HUNK_PATCH,
        binary: false,
        additions: 1,
        deletions: 1,
      },
    ]);
    const [previewChange] =
      getFileChangeOutput(
        codingPreview(
          fileEdit([
            {
              path: "src/a.ts",
              status: "modified",
              patch: HUNK_PATCH,
              binary: false,
              additions: 1,
              deletions: 1,
            },
          ]),
        ),
      )?.changes ?? [];

    if (!previewChange) throw new Error("expected a previewed change");

    expect(fileChangePatch({ change: previewChange, detail })).toBe(HUNK_PATCH);
    expect(fileChangePatch({ change: previewChange, detail: undefined })).toBeUndefined();
  });
});
