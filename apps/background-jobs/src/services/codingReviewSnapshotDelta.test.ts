import { describe, expect, it } from "@effect/vitest";
import {
  CODING_REVIEW_FILE_PATCH_MAX_BYTES,
  CODING_REVIEW_SNAPSHOT_MAX_BYTES,
} from "@reintersect/effect/codingReview";
import { snapshotDelta } from "./codingReviewSnapshotDelta";

const summary = (path: string, hash: string, bytes: number) => ({
  path,
  previousPath: null,
  status: "modified" as const,
  binary: false,
  additions: 1,
  deletions: 0,
  lines: 1,
  bytes,
  hash,
});

describe("snapshotDelta", () => {
  it("never reads patches the review shows without one", () => {
    const delta = snapshotDelta({
      files: [
        { ...summary("logo.png", "1", 60), binary: true },
        { ...summary("script.sh", "2", 80), lines: 0 },
      ],
      stored: [{ path: "script.sh", hash: "2", bytes: 80, stored: false }],
    });

    expect(delta.changed.map(({ path }) => path)).toStrictEqual(["logo.png"]);
    expect(delta.missingPatch).toStrictEqual([]);
    expect(delta.fetch).toStrictEqual([]);
  });

  it("leaves unchanged files alone and lists the ones to replace or remove", () => {
    const delta = snapshotDelta({
      files: [summary("same.ts", "1", 10), summary("edited.ts", "3", 10)],
      stored: [
        { path: "same.ts", hash: "1", bytes: 10, stored: true },
        { path: "edited.ts", hash: "2", bytes: 10, stored: true },
        { path: "gone.ts", hash: "4", bytes: 10, stored: true },
      ],
    });

    expect(delta.removed).toStrictEqual(["gone.ts"]);
    expect(delta.changed.map(({ path }) => path)).toStrictEqual(["edited.ts"]);
    expect(delta.missingPatch).toStrictEqual([]);
    expect(delta.fetch.map(({ path }) => path)).toStrictEqual(["edited.ts"]);
  });

  it("spends what kept patches leave of the budget, skipping files too big to keep", () => {
    const kept = CODING_REVIEW_SNAPSHOT_MAX_BYTES - CODING_REVIEW_FILE_PATCH_MAX_BYTES;
    const delta = snapshotDelta({
      files: [
        summary("kept.ts", "1", kept),
        summary("huge.ts", "2", CODING_REVIEW_FILE_PATCH_MAX_BYTES + 1),
        summary("fits.ts", "3", CODING_REVIEW_FILE_PATCH_MAX_BYTES - 10),
        summary("over.ts", "4", 11),
        summary("unsaved.ts", "5", 10),
      ],
      stored: [
        { path: "kept.ts", hash: "1", bytes: kept, stored: true },
        { path: "unsaved.ts", hash: "5", bytes: 10, stored: false },
      ],
    });

    expect(delta.changed.map(({ path }) => path)).toStrictEqual(["huge.ts", "fits.ts", "over.ts"]);
    expect(delta.missingPatch.map(({ path }) => path)).toStrictEqual(["unsaved.ts"]);
    expect(delta.fetch.map(({ path }) => path)).toStrictEqual(["fits.ts", "unsaved.ts"]);
  });
});
