import type { JSONContent } from "@tiptap/core";
import type { ReviewComment, ReviewLineRange } from "./types";
import { m } from "@reintersect/copy/messages";
import { fileName } from "./reviewFiles";

const SIDE_PREFIX = { additions: "R", deletions: "L" } as const;

export const lineLabel = ({ side, startLine, endLine }: ReviewLineRange) =>
  startLine === endLine
    ? `${SIDE_PREFIX[side]}${startLine}`
    : `${SIDE_PREFIX[side]}${startLine}–${SIDE_PREFIX[side]}${endLine}`;

export const commentFileLabel = (comment: ReviewComment) =>
  `${fileName(comment.path)}:${lineLabel(comment)}`;

const lineSpan = ({ startLine, endLine }: ReviewLineRange) =>
  startLine === endLine ? `${startLine}` : `${startLine}-${endLine}`;

const commentLocation = (comment: ReviewComment) =>
  comment.side === "additions"
    ? m.agents_review_prompt_location({ path: comment.path, lines: lineSpan(comment) })
    : m.agents_review_prompt_location_removed({ path: comment.path, lines: lineSpan(comment) });

const paragraph = (texts: ReadonlyArray<string>): JSONContent => ({
  type: "paragraph",
  content: texts.flatMap((text, index) => [
    ...(index === 0 ? [] : [{ type: "hardBreak" }]),
    ...(text.length === 0 ? [] : [{ type: "text", text }]),
  ]),
});

export const reviewCommentBlocks = (comments: ReadonlyArray<ReviewComment>): JSONContent[] =>
  comments.length === 0
    ? []
    : [
        paragraph([m.agents_review_prompt_heading({ count: comments.length })]),
        ...comments.map((comment) =>
          paragraph([
            commentLocation(comment),
            ...comment.excerpt.map((line) => `> ${line}`),
            ...comment.body.split("\n"),
          ]),
        ),
      ];
