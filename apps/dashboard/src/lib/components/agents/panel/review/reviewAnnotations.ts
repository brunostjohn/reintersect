import type { ReviewComment, ReviewDraft, ReviewLineRange } from "./types.ts";

export type ReviewAnnotation =
  | {
      readonly kind: "draft";
      readonly key: string;
      readonly range: ReviewLineRange;
      readonly draft: ReviewDraft;
    }
  | {
      readonly kind: "comment";
      readonly key: string;
      readonly range: ReviewLineRange;
      readonly comment: ReviewComment;
    };

export const annotationLine = ({ range }: ReviewAnnotation) => range.endLine;

export const annotationsByPath = (
  drafts: ReadonlyArray<ReviewDraft>,
  comments: ReadonlyArray<ReviewComment>,
): ReadonlyMap<string, ReadonlyArray<ReviewAnnotation>> => {
  const entries: ReadonlyArray<readonly [string, ReviewAnnotation]> = [
    ...comments.map(
      (comment) =>
        [
          comment.path,
          { kind: "comment" as const, key: comment.id, range: comment, comment },
        ] as const,
    ),
    ...drafts.map(
      (draft) =>
        [draft.path, { kind: "draft" as const, key: draft.key, range: draft, draft }] as const,
    ),
  ];

  return entries.reduce(
    (groups, [path, item]) => groups.set(path, [...(groups.get(path) ?? []), item]),
    new Map<string, ReadonlyArray<ReviewAnnotation>>(),
  );
};
