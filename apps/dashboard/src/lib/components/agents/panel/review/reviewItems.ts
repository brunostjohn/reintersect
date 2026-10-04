import type { DiffLineAnnotation, FileDiffMetadata } from "@pierre/diffs";
import type { ReviewAnnotation } from "./reviewAnnotations";
import type { ReviewAnnotationSlot, ReviewFile, ReviewItem, ReviewPatch } from "./types.ts";
import { annotationLine } from "./reviewAnnotations";

const CHANGE_TYPES = {
  added: "new",
  deleted: "deleted",
  modified: "change",
  renamed: "rename-changed",
} as const satisfies Record<ReviewFile["status"], FileDiffMetadata["type"]>;

const placeholders = new WeakMap<ReviewFile, FileDiffMetadata>();

const placeholderDiff = (file: ReviewFile) => {
  const cached = placeholders.get(file);

  if (cached !== undefined) return cached;

  const created: FileDiffMetadata = {
    name: file.path,
    prevName: file.previousPath,
    type: CHANGE_TYPES[file.status],
    hunks: [],
    splitLineCount: 0,
    unifiedLineCount: 0,
    isPartial: true,
    deletionLines: [],
    additionLines: [],
    cacheKey: `placeholder:${file.path}:${file.hash}`,
  };

  placeholders.set(file, created);

  return created;
};

const sameAnnotations = (
  left: ReadonlyArray<DiffLineAnnotation<ReviewAnnotationSlot>> | undefined,
  right: ReadonlyArray<DiffLineAnnotation<ReviewAnnotationSlot>>,
) =>
  left?.length === right.length &&
  left.every(
    (annotation, index) =>
      annotation.metadata.key === right[index]?.metadata.key &&
      annotation.side === right[index]?.side &&
      annotation.lineNumber === right[index]?.lineNumber,
  );

interface ReviewItemsOptions {
  readonly files: ReadonlyArray<ReviewFile>;
  readonly patchOf: (file: ReviewFile) => ReviewPatch | undefined;
  readonly annotationsOf: (path: string) => ReadonlyArray<ReviewAnnotation>;
  readonly collapsed: ReadonlySet<string>;
  readonly previous: ReadonlyMap<string, ReviewItem>;
}

export const reviewItems = ({
  files,
  patchOf,
  annotationsOf,
  collapsed,
  previous,
}: ReviewItemsOptions): ReadonlyArray<ReviewItem> =>
  files.map((file) => {
    const patch = patchOf(file);
    const fileDiff = patch?.kind === "ready" ? patch.diff : placeholderDiff(file);
    const annotations = annotationsOf(file.path).map(
      (item): DiffLineAnnotation<ReviewAnnotationSlot> => ({
        side: item.range.side,
        lineNumber: annotationLine(item),
        metadata: { key: item.key },
      }),
    );
    const isCollapsed = patch?.kind !== "ready" || collapsed.has(file.path);
    const before = previous.get(file.path);
    const unchanged =
      before !== undefined &&
      before.fileDiff === fileDiff &&
      before.collapsed === isCollapsed &&
      sameAnnotations(before.annotations, annotations);

    if (unchanged) return before;

    return {
      id: file.path,
      type: "diff",
      fileDiff,
      annotations,
      collapsed: isCollapsed,
      version: (before?.version ?? 0) + 1,
    };
  });
