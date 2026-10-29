import type { StorySegmentGates } from "@reintersect/story-doc";
import type { ProvenanceSource, TextAnchor } from "@reintersect/tiptap/isomorphic";
import type { StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import type { MarkedPart, MarkedText } from "#stories/write/markedText";
import type { TextSpan } from "./sentences.ts";
import { ProvenanceMarkSchema, resolveTextAnchor } from "@reintersect/tiptap/isomorphic";
import { Array, Option, pipe, Schema } from "effect";
import { isOwnPart, markedParts, markText, partsText } from "#stories/write/markedText";
import { sentenceSpans } from "./sentences.ts";

export interface SteerSentence {
  readonly text: string;
  readonly sources: ReadonlyArray<ProvenanceSource>;
}

export interface SteerPassage extends MarkedText {
  readonly sentences: ReadonlyArray<SteerSentence>;
}

const TEXTBLOCK_TYPES: ReadonlyArray<string> = ["paragraph", "heading"];

export const isSteerableBlock = (node: StoryNodeJson) => Array.contains(TEXTBLOCK_TYPES, node.type);

const overlaps = (part: TextSpan, span: TextSpan) => part.start < span.end && part.end > span.start;

const insideSpan = (part: MarkedPart, span: TextSpan) =>
  part.end > part.start ? overlaps(part, span) : span.start < part.start && part.start < span.end;

const widenOverFixed = (parts: ReadonlyArray<MarkedPart>, span: TextSpan) => {
  const fixed = Array.filter(parts, (part) => !isOwnPart(part));

  return {
    start: Array.reduce(fixed, span.start, (start, part) =>
      part.start < start && start < part.end ? part.start : start,
    ),
    end: Array.reduce(fixed, span.end, (end, part) =>
      part.start < end && end < part.end ? part.end : end,
    ),
  };
};

const runSources = (node: StoryNodeJson) =>
  Array.flatMap(node.marks ?? [], (mark) =>
    Option.match(Schema.decodeUnknownOption(ProvenanceMarkSchema)(mark), {
      onNone: () => Array.empty<ProvenanceSource>(),
      onSome: ({ attrs }) => attrs.sources,
    }),
  );

const ownTouching = (parts: ReadonlyArray<MarkedPart>, span: TextSpan) =>
  Array.filter(parts, (part) => isOwnPart(part) && part.end > part.start && overlaps(part, span));

export interface LocatePassageOptions {
  readonly block: StoryNodeJson;
  readonly anchor: TextAnchor;
  readonly gates: StorySegmentGates;
}

export const locatePassage = ({ block, anchor, gates }: LocatePassageOptions) => {
  const parts = markedParts(block, gates);
  const blockText = partsText(parts);

  return pipe(
    Option.fromNullable(resolveTextAnchor({ text: `${blockText}\n`, anchor })),
    Option.filter((range) => Array.isNonEmptyReadonlyArray(ownTouching(parts, range))),
    Option.map((range) =>
      Array.filter(sentenceSpans(blockText, { start: 0, end: blockText.length }), (span) =>
        overlaps(span, range),
      ),
    ),
    Option.flatMap((spans) => Option.liftPredicate(spans, Array.isNonEmptyArray)),
    Option.map((spans): SteerPassage => {
      const span = widenOverFixed(parts, {
        start: Array.headNonEmpty(spans).start,
        end: Array.lastNonEmpty(spans).end,
      });

      return {
        ...markText({ parts, span, marked: (part) => insideSpan(part, span), firstLabel: 1 }),
        sentences: Array.map(spans, (sentence) => ({
          text: blockText.slice(sentence.start, sentence.end),
          sources: Array.flatMap(ownTouching(parts, sentence), ({ nodes }) =>
            Array.flatMap(nodes, runSources),
          ),
        })),
      };
    }),
  );
};
