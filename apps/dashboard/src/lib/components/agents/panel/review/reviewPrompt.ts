import type { JSONContent } from "@tiptap/core";
import type { ReviewComment, ReviewLineRange } from "./types.ts";
import { m } from "@reintersect/copy/messages";

const SIDE_PREFIX = { additions: "R", deletions: "L" } as const;

export const lineLabel = ({ side, startLine, endLine }: ReviewLineRange) =>
  startLine === endLine
    ? `${SIDE_PREFIX[side]}${startLine}`
    : `${SIDE_PREFIX[side]}${startLine}–${SIDE_PREFIX[side]}${endLine}`;

const lineSpan = ({ startLine, endLine }: ReviewLineRange) =>
  startLine === endLine ? `${startLine}` : `${startLine}-${endLine}`;

const commentLocation = (comment: ReviewComment) =>
  comment.side === "additions"
    ? m.agents_review_prompt_location({ path: comment.path, lines: lineSpan(comment) })
    : m.agents_review_prompt_location_removed({ path: comment.path, lines: lineSpan(comment) });

const lines = (texts: ReadonlyArray<string>): JSONContent => ({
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
        lines([m.agents_review_prompt_heading({ count: comments.length })]),
        ...comments.map((comment) =>
          lines([
            commentLocation(comment),
            ...comment.excerpt.map((line) => `> ${line}`),
            ...comment.body.split("\n"),
          ]),
        ),
      ];

export const withReviewComments = (
  content: JSONContent,
  comments: ReadonlyArray<ReviewComment>,
): JSONContent =>
  comments.length === 0
    ? content
    : { ...content, content: [...(content.content ?? []), ...reviewCommentBlocks(comments)] };
