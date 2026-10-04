import type { CodingReviewFileSummary } from "@reintersect/effect/codingReview";
import {
  CODING_REVIEW_FILE_PATCH_MAX_BYTES,
  CODING_REVIEW_SNAPSHOT_MAX_BYTES,
} from "@reintersect/effect/codingReview";

export interface StoredSnapshotFile {
  readonly path: string;
  readonly hash: string;
  readonly bytes: number;
  readonly stored: boolean;
}

interface SnapshotDeltaOptions {
  readonly files: ReadonlyArray<CodingReviewFileSummary>;
  readonly stored: ReadonlyArray<StoredSnapshotFile>;
}

const needsPatch = (file: CodingReviewFileSummary) => !file.binary && file.lines > 0;

export const snapshotDelta = ({ files, stored }: SnapshotDeltaOptions) => {
  const previous = new Map(stored.map((file) => [file.path, file]));
  const listed = new Set(files.map(({ path }) => path));
  const changed = files.filter((file) => previous.get(file.path)?.hash !== file.hash);
  const missingPatch = files.filter((file) => {
    const before = previous.get(file.path);

    return before?.hash === file.hash && !before.stored && needsPatch(file);
  });
  const keptBytes = files.reduce((total, file) => {
    const before = previous.get(file.path);

    return before?.hash === file.hash && before.stored ? total + file.bytes : total;
  }, 0);
  const budget = { remaining: CODING_REVIEW_SNAPSHOT_MAX_BYTES - keptBytes };
  const fetch = [...changed, ...missingPatch].filter((file) => {
    const fits =
      needsPatch(file) &&
      file.bytes <= CODING_REVIEW_FILE_PATCH_MAX_BYTES &&
      file.bytes <= budget.remaining;

    if (fits) budget.remaining -= file.bytes;

    return fits;
  });

  return {
    removed: stored.filter(({ path }) => !listed.has(path)).map(({ path }) => path),
    changed,
    missingPatch,
    fetch,
  };
};
