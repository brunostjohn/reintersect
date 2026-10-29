import type { StoryCitationRef } from "@reintersect/effect/schema";
import type { ProvenanceMessageSourceKind, ProvenanceSource } from "@reintersect/tiptap/isomorphic";
import type { StoryParagraph, StorySentence } from "#stories/write/contract";
import type { StoryHistoryDated, StoryInlineLink, StoryPassContext } from "#stories/write/types";
import { ProvenanceCallResourceSourceSchema } from "@reintersect/tiptap/isomorphic";
import {
  STORY_BLOCK_ID_ATTR,
  STORY_HISTORY_AT_ATTR,
  STORY_HISTORY_UNTIL_ATTR,
  type StoryMarkJson,
  StoryMarkJsonSchema,
  type StoryNodeJson,
} from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, DateTime, Option, pipe, Schema } from "effect";
import { provenanceKey } from "#stories/write/blockList";
import { linkedParts } from "#stories/write/linkText";
import { markerLabels } from "#stories/write/markedText";
import { STORY_HEADING_KIND, STORY_PARAGRAPH_KIND } from "#stories/write/types";

export const STORY_SECTION_HEADING_LEVEL = 2;

const SENTENCE_GAP = " ";

const MESSAGE_CITATION_KINDS: Readonly<
  Record<ProvenanceMessageSourceKind, StoryCitationRef["kind"]>
> = {
  post: "conversation",
  reply: "reply",
  resolution_note: "decision",
  chat_message: "chatMessage",
  dm_message: "dmMessage",
  decision: "decision",
  agent_message: "agentMessage",
  coding_session: "codingSession",
};

export const citedSources = (ctx: StoryPassContext, cites: ReadonlyArray<string>) =>
  pipe(
    Array.filterMap(cites, (key) =>
      Option.map(Option.fromNullable(ctx.evidence.get(key)), ({ provenance }) => provenance),
    ),
    Array.dedupeWith((left, right) => provenanceKey(left) === provenanceKey(right)),
  );

export const citedAt = (ctx: StoryPassContext, sentences: ReadonlyArray<StorySentence>) =>
  pipe(
    Array.flatMap(sentences, ({ cite }) => cite),
    Array.filterMap((key) =>
      Option.map(Option.fromNullable(ctx.evidence.get(key)), ({ at }) => at),
    ),
    Array.match({
      onEmpty: () => ctx.now,
      onNonEmpty: ([first, ...rest]) =>
        Array.reduce(rest, first, (latest, at) => DateTime.max(latest, at)),
    }),
  );

export const citationRefOf = (source: ProvenanceSource) =>
  source.kind === "resource"
    ? Option.map(
        Schema.decodeUnknownOption(ProvenanceCallResourceSourceSchema)(source),
        ({ part }): StoryCitationRef => ({ kind: "call", id: part.call.callId }),
      )
    : Option.some<StoryCitationRef>({ kind: MESSAGE_CITATION_KINDS[source.kind], id: source.ref });

export const citationRefs = (ctx: StoryPassContext, cites: ReadonlyArray<string>) =>
  pipe(
    Array.filterMap(citedSources(ctx, cites), citationRefOf),
    Array.dedupeWith((left, right) => left.kind === right.kind && left.id === right.id),
  );

const provenanceMarks = (sources: ReadonlyArray<ProvenanceSource>) =>
  Array.match(sources, {
    onEmpty: () => Array.empty<StoryMarkJson>(),
    onNonEmpty: (cited) =>
      Option.toArray(
        Schema.decodeUnknownOption(Schema.parseJson(StoryMarkJsonSchema))(
          JSON.stringify({ type: "provenance", attrs: { sources: cited } }),
        ),
      ),
  });

const textNode = (text: string, marks: ReadonlyArray<StoryMarkJson>): StoryNodeJson =>
  Array.isNonEmptyReadonlyArray(marks) ? { type: "text", text, marks } : { type: "text", text };

const markedNode = (node: StoryNodeJson, marks: ReadonlyArray<StoryMarkJson>): StoryNodeJson =>
  Array.isNonEmptyReadonlyArray(marks)
    ? { ...node, marks: [...(node.marks ?? []), ...marks] }
    : node;

export const SENTENCE_GAP_NODE = textNode(SENTENCE_GAP, []);

const sentenceLinks = (ctx: StoryPassContext, { text, cite }: StorySentence) =>
  Array.isNonEmptyReadonlyArray(markerLabels(text))
    ? Array.empty<StoryInlineLink>()
    : Array.filter(ctx.inlineLinks ?? Array.empty<StoryInlineLink>(), ({ keys }) =>
        Array.some(keys, (key) => Array.contains(cite, key)),
      );

const linkedSentence = (ctx: StoryPassContext, sentence: StorySentence) => {
  const marks = provenanceMarks(citedSources(ctx, sentence.cite));

  return Array.map(linkedParts(sentence.text, sentenceLinks(ctx, sentence)), (part) =>
    part._tag === "Text" ? textNode(part.text, marks) : markedNode(part.node, marks),
  );
};

export const sentenceRuns = (ctx: StoryPassContext, sentences: ReadonlyArray<StorySentence>) =>
  Array.flatMap(sentences, (sentence, index) => [
    ...(index === 0 ? [] : [SENTENCE_GAP_NODE]),
    ...linkedSentence(ctx, sentence),
  ]);

const isoDate = (at: DateTime.Utc) => DateTime.formatIsoDateUtc(at);

export const historyDateAttrs = ({ at, until }: StoryHistoryDated) => ({
  [STORY_HISTORY_AT_ATTR]: isoDate(at),
  [STORY_HISTORY_UNTIL_ATTR]: Option.getOrNull(Option.map(until, isoDate)),
});

export const withHistoryDates = (node: StoryNodeJson, dated: StoryHistoryDated): StoryNodeJson =>
  node.type === STORY_PARAGRAPH_KIND
    ? { ...node, attrs: { ...node.attrs, ...historyDateAttrs(dated) } }
    : node;

interface ParagraphNodeOptions {
  readonly ctx: StoryPassContext;
  readonly sentences: ReadonlyArray<StorySentence>;
  readonly lead: Option.Option<string>;
  readonly dated?: StoryHistoryDated;
}

export const paragraphNode = ({ ctx, sentences, lead, dated }: ParagraphNodeOptions) => {
  const paragraph: StoryNodeJson = {
    type: STORY_PARAGRAPH_KIND,
    attrs: { [STORY_BLOCK_ID_ATTR]: null },
    content: [
      ...Option.toArray(Option.map(lead, (text) => textNode(text, []))),
      ...sentenceRuns(ctx, sentences),
    ],
  };

  return Option.match(Option.fromNullable(dated), {
    onNone: () => paragraph,
    onSome: (dates) => withHistoryDates(paragraph, dates),
  });
};

export const proseNodes = (ctx: StoryPassContext, paragraphs: ReadonlyArray<StoryParagraph>) =>
  Array.map(paragraphs, ({ sentences }) => paragraphNode({ ctx, sentences, lead: Option.none() }));

export const headingNode = (text: string): StoryNodeJson => ({
  type: STORY_HEADING_KIND,
  attrs: { [STORY_BLOCK_ID_ATTR]: null, level: STORY_SECTION_HEADING_LEVEL },
  content: [textNode(text, [])],
});

export const historyEntryNode = (ctx: StoryPassContext, sentences: ReadonlyArray<StorySentence>) =>
  paragraphNode({
    ctx,
    sentences,
    lead: Option.none(),
    dated: { at: citedAt(ctx, sentences), until: Option.none() },
  });
