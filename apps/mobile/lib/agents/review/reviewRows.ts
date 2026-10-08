import type {
  ReviewAnnotation,
  ReviewComment,
  ReviewDraft,
  ReviewFile,
  ReviewLineRange,
  ReviewPatch,
  ReviewRow,
} from "./types";
import { diffLineTarget, hunkGap } from "./reviewPatch";

interface ReviewRowsOptions {
  readonly files: ReadonlyArray<ReviewFile>;
  readonly patchOf: (file: ReviewFile) => ReviewPatch | undefined;
  readonly collapsed: ReadonlySet<string>;
  readonly drafts: ReadonlyArray<ReviewDraft>;
  readonly comments: ReadonlyArray<ReviewComment>;
}

export const annotationRowKey = (path: string, key: string) => `${path}:note:${key}`;

const anchorKey = (path: string, { side, endLine }: Pick<ReviewLineRange, "side" | "endLine">) =>
  `${path}\u001f${side}\u001f${endLine}`;

const annotationsByAnchor = (
  drafts: ReadonlyArray<ReviewDraft>,
  comments: ReadonlyArray<ReviewComment>,
) => {
  const entries: ReadonlyArray<readonly [string, ReviewAnnotation]> = [
    ...comments.map(
      (comment) =>
        [anchorKey(comment.path, comment), { kind: "comment", key: comment.id, comment }] as const,
    ),
    ...drafts.map(
      (draft) => [anchorKey(draft.path, draft), { kind: "draft", key: draft.key, draft }] as const,
    ),
  ];

  return entries.reduce(
    (groups, [key, item]) => groups.set(key, [...(groups.get(key) ?? []), item]),
    new Map<string, ReadonlyArray<ReviewAnnotation>>(),
  );
};

const fileRows = (
  file: ReviewFile,
  patch: ReviewPatch | undefined,
  annotations: ReadonlyMap<string, ReadonlyArray<ReviewAnnotation>>,
): ReadonlyArray<ReviewRow> =>
  patch?.kind !== "ready"
    ? []
    : patch.patch.hunks.flatMap((hunk, index) => {
        const gap = hunkGap(patch.patch.hunks, index);
        const gapRow: ReadonlyArray<ReviewRow> =
          gap > 0 ? [{ type: "gap", key: `${file.path}:gap:${index}`, count: gap }] : [];

        return [
          ...gapRow,
          ...hunk.lines.flatMap((line, at): ReadonlyArray<ReviewRow> => {
            const target = diffLineTarget(line);
            const notes = annotations.get(
              anchorKey(file.path, { side: target.side, endLine: target.lineNumber }),
            );

            return [
              { type: "line", key: `${file.path}:${index}:${at}`, path: file.path, line, target },
              ...(notes ?? []).map(
                (annotation): ReviewRow => ({
                  type: "annotation",
                  key: annotationRowKey(file.path, annotation.key),
                  annotation,
                }),
              ),
            ];
          }),
        ];
      });

export const reviewRows = ({ files, patchOf, collapsed, drafts, comments }: ReviewRowsOptions) => {
  const annotations = annotationsByAnchor(drafts, comments);

  return files.flatMap((file): ReadonlyArray<ReviewRow> => {
    const patch = patchOf(file);
    const isCollapsed = patch?.kind !== "ready" || collapsed.has(file.path);

    return [
      { type: "file", key: `file:${file.path}`, file, patch, collapsed: isCollapsed },
      ...(isCollapsed ? [] : fileRows(file, patch, annotations)),
    ];
  });
};
