import type { StoryGate } from "@reintersect/effect/schema";
import type { ProvenanceSource } from "@reintersect/tiptap/isomorphic";
import type { StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import { ProvenanceMarkSchema, plainTextFromContent } from "@reintersect/tiptap/isomorphic";
import {
  GateMarkAttrsSchema,
  STORY_GATE_MARK,
  STORY_NODE,
} from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Match, Option, pipe, Schema } from "effect";
import { SENTENCE_BREAK } from "#voice/check";

export interface StoryTextSentence {
  readonly text: string;
  readonly sources: ReadonlyArray<ProvenanceSource>;
  readonly gate: Option.Option<StoryGate>;
}

interface PlacedRun {
  readonly text: string;
  readonly sources: ReadonlyArray<ProvenanceSource>;
  readonly gate: Option.Option<StoryGate>;
  readonly start: number;
  readonly end: number;
}

interface TextSpan {
  readonly start: number;
  readonly end: number;
}

const TEXTBLOCK_TYPES: ReadonlyArray<string> = ["paragraph", "heading", "codeBlock"];

const SENTENCE_BREAKS = new RegExp(SENTENCE_BREAK.source, "g");

const marksOf = (node: StoryNodeJson) =>
  node.type === STORY_NODE.hiddenInline ? [] : (node.marks ?? []);

const runSources = (node: StoryNodeJson) =>
  Array.flatMap(marksOf(node), (mark) =>
    Option.match(Schema.decodeUnknownOption(ProvenanceMarkSchema)(mark), {
      onNone: () => Array.empty<ProvenanceSource>(),
      onSome: ({ attrs }) => attrs.sources,
    }),
  );

const runGate = (node: StoryNodeJson) =>
  pipe(
    Array.findFirst(marksOf(node), (mark) => mark.type === STORY_GATE_MARK),
    Option.flatMap((mark) => Schema.decodeUnknownOption(GateMarkAttrsSchema)(mark.attrs)),
    Option.map(({ gate }) => gate),
  );

const MentionTextSchema = Schema.Struct({ text: Schema.String });

const ReferenceTitleSchema = Schema.Struct({ title: Schema.String });

const plainLeafText = (node: StoryNodeJson) =>
  plainTextFromContent({ type: node.type, attrs: node.attrs });

const leafText = (node: StoryNodeJson) =>
  Match.value(node.type).pipe(
    Match.when("text", () => node.text ?? ""),
    Match.when("hardBreak", () => "\n"),
    Match.when("mention", () =>
      Option.match(Schema.decodeUnknownOption(MentionTextSchema)(node.attrs), {
        onNone: () => plainLeafText(node),
        onSome: ({ text }) => text,
      }),
    ),
    Match.when("externalReference", () =>
      Option.match(Schema.decodeUnknownOption(ReferenceTitleSchema)(node.attrs), {
        onNone: () => plainLeafText(node),
        onSome: ({ title }) => title,
      }),
    ),
    Match.orElse(() => plainLeafText(node)),
  );

const placedRuns = (textblock: StoryNodeJson) =>
  Array.mapAccum(textblock.content ?? [], 0, (offset, node): readonly [number, PlacedRun] => {
    const text = leafText(node);

    return [
      offset + text.length,
      {
        text,
        sources: runSources(node),
        gate: runGate(node),
        start: offset,
        end: offset + text.length,
      },
    ];
  })[1];

const trimmedSpan = (text: string, { start, end }: TextSpan) => {
  const slice = text.slice(start, end);
  const lead = slice.length - slice.trimStart().length;
  const body = slice.trim();

  return Option.liftPredicate(
    { start: start + lead, end: start + lead + body.length },
    () => body !== "",
  );
};

const sentenceSpans = (text: string) => {
  const breaks = Array.fromIterable(text.matchAll(SENTENCE_BREAKS));
  const starts = [0, ...Array.map(breaks, (match) => match.index + match[0].length)];
  const ends = [...Array.map(breaks, ({ index }) => index), text.length];

  return Array.filterMap(Array.zip(starts, ends), ([start, end]) =>
    trimmedSpan(text, { start, end }),
  );
};

const sharedGate = (runs: ReadonlyArray<PlacedRun>) => {
  const gates = Array.getSomes(Array.map(runs, ({ gate }) => gate));

  return Option.filter(
    Array.head(gates),
    (first) => gates.length === runs.length && Array.every(gates, (gate) => gate === first),
  );
};

const textblockSentences = (textblock: StoryNodeJson) => {
  const runs = placedRuns(textblock);
  const text = Array.join(
    Array.map(runs, (run) => run.text),
    "",
  );

  return Array.map(sentenceSpans(text), (span): StoryTextSentence => {
    const touching = Array.filter(runs, (run) => {
      const from = Math.max(run.start, span.start);
      const to = Math.min(run.end, span.end);

      return from < to && text.slice(from, to).trim() !== "";
    });

    return {
      text: text.slice(span.start, span.end),
      sources: Array.flatMap(touching, ({ sources }) => sources),
      gate: sharedGate(touching),
    };
  });
};

const textblocksOf = (node: StoryNodeJson): ReadonlyArray<StoryNodeJson> =>
  Array.contains(TEXTBLOCK_TYPES, node.type)
    ? [node]
    : Array.flatMap(node.content ?? [], textblocksOf);

export const storyNodeSentences = (node: StoryNodeJson) =>
  Array.flatMap(textblocksOf(node), textblockSentences);

export const storyInlineText = (node: StoryNodeJson) =>
  Array.join(Array.map(node.content ?? [], leafText), "").trim();
