import type { PublicStoryQuoteAttrs } from "@reintersect/effect/types";
import type { QuoteSource } from "@reintersect/tiptap/isomorphic";
import type { JSONContent } from "@tiptap/core";
import type {
  StoryBlockOwnership,
  StoryCleanContext,
  StoryCleanInput,
  StoryCleanMark,
  StoryQuoteFact,
} from "./types";
import { PUBLIC_STORY_QUOTE_NODE } from "@reintersect/effect/types";
import { sourcesEvidenceRefs } from "@reintersect/story-doc";
import { QUOTE_NODE_TYPE, QuoteSourceSchema } from "@reintersect/tiptap/isomorphic";
import {
  STORY_BLOCK_ID_ATTR,
  STORY_GATE_MARK,
  STORY_NODE,
} from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, DateTime, HashMap, Match, Option, pipe, Schema, Struct } from "effect";
import { fileKey, STORY_CITE_MARK, storyKey } from "./storyKeys";

const PROVENANCE_MARK = "provenance";

const DROPPED_NODE_TYPES: ReadonlySet<string> = new Set([
  STORY_NODE.title,
  STORY_NODE.region,
  STORY_NODE.privateSection,
  STORY_NODE.hiddenBlock,
  STORY_NODE.hiddenInline,
  STORY_NODE.agentPrompt,
  STORY_NODE.live,
  STORY_NODE.messageRun,
  "videoMoment",
]);

const MEDIA_NODE_TYPES: ReadonlySet<string> = new Set(["image", "file", "video"]);

const REFERENCE_NODE_TYPES: ReadonlySet<string> = new Set(["externalReference", "referenceBlock"]);

const KEPT_CELL_TYPES: ReadonlySet<string> = new Set(["tableCell", "tableHeader"]);

const EMPTY_PARAGRAPH: JSONContent = { type: "paragraph" };

const NO_FACT: StoryQuoteFact = { author: null, place: null, at: null };

const PERSON_OWNED: StoryBlockOwnership = { machine: false, deletable: false };

const QuoteSourceAttrsSchema = Schema.Struct({ source: QuoteSourceSchema });

const PostMentionSchema = Schema.Struct({ itemType: Schema.Literal("post") });

const ReintersectReferenceSchema = Schema.Struct({ provider: Schema.Literal("reintersect") });

const MediaIdSchema = Schema.Struct({ id: Schema.NonEmptyString });

const BlockIdSchema = Schema.Struct({ [STORY_BLOCK_ID_ATTR]: Schema.NonEmptyString });

interface Cleaned {
  readonly nodes: ReadonlyArray<JSONContent>;
  readonly fileIds: ReadonlyArray<string>;
}

interface StoryQuote {
  readonly attrs: PublicStoryQuoteAttrs;
  readonly keys: ReadonlyArray<string>;
}

interface ToJsonOptions {
  readonly node: StoryCleanInput;
  readonly marks: ReadonlyArray<StoryCleanMark>;
  readonly content: Option.Option<ReadonlyArray<JSONContent>>;
}

interface CleanChildrenOptions {
  readonly node: StoryCleanInput;
  readonly marks: ReadonlyArray<StoryCleanMark>;
  readonly content: ReadonlyArray<StoryCleanInput>;
  readonly context: StoryCleanContext;
}

const NOTHING: Cleaned = { nodes: [], fileIds: [] };

const isoOf = (ms: number | null) =>
  pipe(Option.fromNullable(ms), Option.map(DateTime.unsafeMake), Option.map(DateTime.formatIso));

const factOf = (context: StoryCleanContext, key: string) =>
  Option.getOrElse(HashMap.get(context.facts.quotes, key), () => NO_FACT);

const storyQuoteOf = (source: QuoteSource, context: StoryCleanContext) =>
  Match.value(source).pipe(
    Match.withReturnType<StoryQuote>(),
    Match.discriminatorsExhaustive("kind")({
      reply: ({ id }) => ({
        attrs: { kind: "message", ...factOf(context, `reply:${id}`) },
        keys: [storyKey({ kind: "chatMessage", id })],
      }),
      post: ({ id }) => ({
        attrs: { kind: "conversation", ...factOf(context, `post:${id}`) },
        keys: [storyKey({ kind: "conversation", id })],
      }),
      call: ({ id, spokenAt }) => ({
        attrs: { kind: "call", author: null, place: null, at: Option.getOrNull(isoOf(spokenAt)) },
        keys: [storyKey({ kind: "call", id })],
      }),
      callMessage: ({ callId, authorName, sentAt }) => ({
        attrs: {
          kind: "callMessage",
          author: { name: authorName, avatarUrl: null },
          place: null,
          at: Option.getOrNull(isoOf(sentAt)),
        },
        keys: [storyKey({ kind: "call", id: callId })],
      }),
      callSummary: ({ id }) => ({
        attrs: { kind: "callSummary", ...NO_FACT },
        keys: [storyKey({ kind: "call", id })],
      }),
      video: ({ id }) => ({
        attrs: { kind: "video", ...NO_FACT },
        keys: [fileKey(id), ...Option.toArray(HashMap.get(context.facts.videoOwners, id))],
      }),
    }),
  );

const ownedQuoteOf = (source: QuoteSource, context: StoryCleanContext) =>
  Option.liftPredicate(
    storyQuoteOf(source, context),
    () => source.kind !== "video" || HashMap.has(context.facts.videoOwners, source.id),
  );

const withoutTitles = (node: StoryCleanInput) =>
  Match.value(node).pipe(
    Match.when(
      ({ type, attrs }) => type === "mention" && Schema.is(PostMentionSchema)(attrs),
      (mention) => ({ ...mention, attrs: { ...mention.attrs, text: null } }),
    ),
    Match.when(
      ({ type, attrs }) =>
        REFERENCE_NODE_TYPES.has(type ?? "") && Schema.is(ReintersectReferenceSchema)(attrs),
      (reference) => ({ ...reference, attrs: { ...reference.attrs, title: null } }),
    ),
    Match.orElse((other) => other),
  );

const toJson = ({ node, marks, content }: ToJsonOptions): JSONContent => ({
  ...Struct.omit(node, "marks", "content"),
  ...(Array.isNonEmptyReadonlyArray(marks)
    ? { marks: Array.map(marks, (mark) => ({ ...mark })) }
    : {}),
  ...Option.match(content, {
    onNone: () => ({}),
    onSome: (children) => ({ content: [...children] }),
  }),
});

const isProvenance = (mark: StoryCleanMark) => mark.type === PROVENANCE_MARK;

const citeMark = (marks: ReadonlyArray<StoryCleanMark>, context: StoryCleanContext) =>
  pipe(
    Array.filter(marks, isProvenance),
    Array.flatMap(({ attrs }) => sourcesEvidenceRefs(attrs?.sources)),
    Array.map(storyKey),
    Array.dedupe,
    Option.liftPredicate(Array.isNonEmptyReadonlyArray),
    Option.map(
      (keys): StoryCleanMark => ({
        type: STORY_CITE_MARK,
        attrs: { keys, machine: context.machine, deletable: context.deletable },
      }),
    ),
  );

const cleanMarks = (node: StoryCleanInput, context: StoryCleanContext) =>
  Option.map(
    Option.liftPredicate(
      node.marks ?? [],
      (marks) => !Array.some(marks, ({ type }) => type === STORY_GATE_MARK),
    ),
    (marks) => [
      ...Array.filter(marks, (mark) => !isProvenance(mark)),
      ...Option.toArray(citeMark(marks, context)),
    ],
  );

const ownedBy = (node: StoryCleanInput, context: StoryCleanContext) =>
  Option.match(Schema.decodeUnknownOption(BlockIdSchema)(node.attrs), {
    onNone: () => context,
    onSome: (attrs) => ({
      ...context,
      ...Option.getOrElse(
        HashMap.get(context.origins, attrs[STORY_BLOCK_ID_ATTR]),
        () => PERSON_OWNED,
      ),
    }),
  });

const cleanChildren = ({ node, marks, content, context }: CleanChildrenOptions) => {
  const children = Array.map(content, (child) => cleanNode(child, context));
  const nodes = Array.flatMap(children, ({ nodes: cleaned }) => cleaned);
  const fileIds = Array.flatMap(children, ({ fileIds: owned }) => owned);
  const emptied = Array.isNonEmptyReadonlyArray(content) && nodes.length === 0;
  const kept = (shown: ReadonlyArray<JSONContent>) => [
    toJson({ node, marks, content: Option.some(shown) }),
  ];

  if (!emptied) return { nodes: kept(nodes), fileIds };

  return KEPT_CELL_TYPES.has(node.type ?? "")
    ? { nodes: kept([EMPTY_PARAGRAPH]), fileIds }
    : NOTHING;
};

const cleanQuote = (node: StoryCleanInput, context: StoryCleanContext): Cleaned =>
  Option.match(
    Option.flatMap(Schema.decodeUnknownOption(QuoteSourceAttrsSchema)(node.attrs), ({ source }) =>
      ownedQuoteOf(source, context),
    ),
    {
      onNone: () => NOTHING,
      onSome: ({ attrs, keys }) => {
        const words = cleanChildren({
          node: { type: PUBLIC_STORY_QUOTE_NODE, attrs: { ...attrs, keys } },
          marks: [],
          content: node.content ?? [],
          context,
        });

        return Array.isNonEmptyReadonlyArray(node.content ?? []) ? words : NOTHING;
      },
    },
  );

const cleanMedia = (node: StoryCleanInput, context: StoryCleanContext): Cleaned =>
  Option.match(cleanMarks(node, context), {
    onNone: () => NOTHING,
    onSome: (marks) => ({
      nodes: [toJson({ node, marks, content: Option.none() })],
      fileIds: Option.match(Schema.decodeUnknownOption(MediaIdSchema)(node.attrs), {
        onNone: () => [],
        onSome: ({ id }) => [id],
      }),
    }),
  });

const cleanChart = (node: StoryCleanInput, context: StoryCleanContext): Cleaned => {
  const keys = Array.dedupe(Array.map(sourcesEvidenceRefs(node.attrs?.sources), storyKey));
  const attrs = { ...node.attrs, sources: [], keys, machine: context.machine };

  return {
    nodes: [toJson({ node: { ...node, attrs }, marks: [], content: Option.none() })],
    fileIds: [],
  };
};

const cleanContainer = (node: StoryCleanInput, context: StoryCleanContext): Cleaned =>
  Option.match(cleanMarks(node, context), {
    onNone: () => NOTHING,
    onSome: (marks) => {
      const titled = withoutTitles(node);

      return Option.match(Option.fromNullable(titled.content), {
        onNone: () => ({
          nodes: [toJson({ node: titled, marks, content: Option.none() })],
          fileIds: [],
        }),
        onSome: (content) => cleanChildren({ node: titled, marks, content, context }),
      });
    },
  });

export const cleanNode = (node: StoryCleanInput, parent: StoryCleanContext): Cleaned => {
  const context = ownedBy(node, parent);

  return Match.value(node.type ?? "").pipe(
    Match.when(
      (type) => DROPPED_NODE_TYPES.has(type),
      () => NOTHING,
    ),
    Match.when(QUOTE_NODE_TYPE, () => cleanQuote(node, context)),
    Match.when(
      (type) => MEDIA_NODE_TYPES.has(type),
      () => cleanMedia(node, context),
    ),
    Match.when(STORY_NODE.chart, () => cleanChart(node, context)),
    Match.orElse(() => cleanContainer(node, context)),
  );
};

const quoteSourceOf = (node: StoryCleanInput) =>
  node.type === QUOTE_NODE_TYPE
    ? Option.map(
        Schema.decodeUnknownOption(QuoteSourceAttrsSchema)(node.attrs),
        ({ source }) => source,
      )
    : Option.none<QuoteSource>();

export const storyQuoteSources = (
  nodes: ReadonlyArray<StoryCleanInput>,
): ReadonlyArray<QuoteSource> =>
  Array.flatMap(nodes, (node) => [
    ...Option.toArray(quoteSourceOf(node)),
    ...storyQuoteSources(node.content ?? []),
  ]);
