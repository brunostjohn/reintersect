import type { StoryGate } from "@reintersect/effect/schema";
import type { StoryInlinePosition, StoryPassageRange } from "./schema.ts";
import type { LocatedBlock } from "./types.ts";
import {
  canonicalStoryPassage,
  resolveTextAnchor,
  storyPassageSegments,
  storyPassageText,
  type TextAnchor,
} from "@reintersect/tiptap/isomorphic";
import { Array, Match, Option } from "effect";
import { childPositions } from "#anchors";

export interface TextRangePositions {
  readonly from: number;
  readonly to: number;
}

export interface ResolvedPassage extends TextRangePositions {
  readonly gate: StoryGate | null;
}

const inlineSpans = (block: LocatedBlock) => {
  const children = childPositions(block.node, block.pos + 1);
  const starts = Array.scan(children, 0, (offset, { node }) => offset + node.textContent.length);

  return Array.zipWith(children, starts, ({ node, pos }, textStart) => ({
    node,
    pos,
    textStart,
    textEnd: textStart + node.textContent.length,
  }));
};

const startPos = (block: LocatedBlock, offset: number) =>
  Option.match(
    Array.findFirst(inlineSpans(block), (span) => span.textEnd > offset),
    {
      onNone: () => block.pos + block.node.nodeSize - 1,
      onSome: (span) => (span.node.isText ? span.pos + offset - span.textStart : span.pos),
    },
  );

const endPos = (block: LocatedBlock, offset: number) =>
  Option.match(
    Array.findLast(inlineSpans(block), (span) => span.textStart < offset),
    {
      onNone: () => block.pos + 1,
      onSome: (span) =>
        span.node.isText
          ? span.pos + Math.min(offset, span.textEnd) - span.textStart
          : span.pos + span.node.nodeSize,
    },
  );

const resolveRange = (block: LocatedBlock, anchor: TextAnchor) =>
  Option.map(
    Option.fromNullable(resolveTextAnchor({ text: block.node.textContent, anchor })),
    (range): TextRangePositions => ({
      from: startPos(block, range.start),
      to: endPos(block, range.end),
    }),
  );

export const inlinePosition = (block: LocatedBlock, at: StoryInlinePosition) =>
  Match.value(at).pipe(
    Match.when("start", () => Option.some(block.pos + 1)),
    Match.when("end", () => Option.some(block.pos + block.node.nodeSize - 1)),
    Match.orElse((anchor) => Option.map(resolveRange(block, anchor), ({ to }) => to)),
  );

export const resolvePassage = (block: LocatedBlock, range: StoryPassageRange) => {
  const passage = storyPassageText(block.node);

  return Option.flatMap(canonicalStoryPassage(passage, range), ({ range: matched, run }) => {
    const segments = storyPassageSegments(passage.spans, matched);

    return Option.map(
      Option.all([Array.head(segments), Array.last(segments)]),
      ([first, last]): ResolvedPassage => ({
        from: block.pos + first.from,
        to: block.pos + last.to,
        gate: run.gate,
      }),
    );
  });
};

export const spansWithin = (block: LocatedBlock, { from, to }: TextRangePositions) =>
  Array.filter(inlineSpans(block), (span) => span.pos < to && span.pos + span.node.nodeSize > from);
