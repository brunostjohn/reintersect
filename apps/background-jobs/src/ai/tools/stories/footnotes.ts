import type { ProvenanceMessageSourceKind, ProvenanceSource } from "@reintersect/tiptap/isomorphic";
import type { StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import type { JSONContent } from "@tiptap/core";
import { ProvenanceMarkSchema, ProvenanceSourceSchema } from "@reintersect/tiptap/isomorphic";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, HashMap, Option, Order, pipe, Schema } from "effect";
import { provenanceKey } from "#stories/write/blockList";

export interface StoryFootnote {
  readonly number: number;
  readonly source: ProvenanceSource;
  readonly url: string;
}

export interface FootnoteStoryOptions {
  readonly doc: StoryNodeJson;
  readonly sources: ReadonlyArray<ProvenanceSource>;
  readonly links: HashMap.HashMap<string, string>;
}

type FootnoteNumbers = HashMap.HashMap<string, number>;

const MARKER_OPEN = "\u{E000}";

const MARKER_CLOSE = "\u{E001}";

const MARKER_PATTERN = /\u{E000}(\d+)\u{E001}/gu;

const ChartSourcesSchema = Schema.Struct({ sources: Schema.Array(ProvenanceSourceSchema) });

const SOURCE_LABELS: Readonly<Record<ProvenanceMessageSourceKind, string>> = {
  post: "Conversation",
  reply: "Reply",
  resolution_note: "Decision note",
  chat_message: "Chat message",
  dm_message: "Direct message",
  decision: "Decision",
  agent_message: "Agent answer",
  coding_session: "Coding session",
};

const markSources = (node: StoryNodeJson) =>
  Array.flatMap(node.marks ?? [], (mark) =>
    Option.match(Schema.decodeUnknownOption(ProvenanceMarkSchema)(mark), {
      onNone: () => Array.empty<ProvenanceSource>(),
      onSome: ({ attrs }) => attrs.sources,
    }),
  );

const chartSources = (node: StoryNodeJson) =>
  Option.match(Schema.decodeUnknownOption(ChartSourcesSchema)(node.attrs), {
    onNone: () => Array.empty<ProvenanceSource>(),
    onSome: ({ sources }) => sources,
  });

const ownSources = (node: StoryNodeJson) => {
  if (node.type === STORY_NODE.hiddenInline) return Array.empty<ProvenanceSource>();

  return node.type === STORY_NODE.chart ? chartSources(node) : markSources(node);
};

const nestedSources = (node: StoryNodeJson): ReadonlyArray<ProvenanceSource> =>
  node.type === STORY_NODE.agentPrompt
    ? []
    : [...ownSources(node), ...Array.flatMap(node.content ?? [], nestedSources)];

export const citedSources = (doc: StoryNodeJson) =>
  Array.dedupeWith(
    nestedSources(doc),
    (left, right) => provenanceKey(left) === provenanceKey(right),
  );

const markerOf = (node: StoryNodeJson, numbers: FootnoteNumbers) =>
  pipe(
    ownSources(node),
    Array.filterMap((source) => HashMap.get(numbers, provenanceKey(source))),
    Array.dedupe,
    Array.sort(Order.number),
    Array.map((number) => `${MARKER_OPEN}${number}${MARKER_CLOSE}`),
    Array.join(""),
  );

const markerNode = (node: StoryNodeJson, marker: string) =>
  node.type === STORY_NODE.chart
    ? { type: "paragraph", content: [{ type: "text", text: marker }] }
    : { type: "text", text: marker };

const markedChildren = (
  children: ReadonlyArray<StoryNodeJson>,
  numbers: FootnoteNumbers,
): Array<JSONContent> =>
  Array.flatMap(children, (child, index) => {
    const marker = markerOf(child, numbers);
    const continues = Option.exists(
      Array.get(children, index + 1),
      (next) => markerOf(next, numbers) === marker,
    );
    const rewritten = withMarkers(child, numbers);

    return marker === "" || continues ? [rewritten] : [rewritten, markerNode(child, marker)];
  });

const withMarkers = (node: StoryNodeJson, numbers: FootnoteNumbers): JSONContent => {
  const { content, marks, ...rest } = node;

  return {
    ...rest,
    ...(marks === undefined ? {} : { marks: Array.map(marks, (mark) => ({ ...mark })) }),
    ...(content === undefined ? {} : { content: markedChildren(content, numbers) }),
  };
};

export const footnoteStory = ({ doc, sources, links }: FootnoteStoryOptions) => {
  const footnotes = Array.map(
    Array.filterMap(sources, (source) =>
      Option.map(HashMap.get(links, provenanceKey(source)), (url) => ({ source, url })),
    ),
    (linked, index) => ({ ...linked, number: index + 1 }),
  );
  const numbers = HashMap.fromIterable(
    Array.map(footnotes, ({ number, source }) => [provenanceKey(source), number] as const),
  );

  return { doc: withMarkers(doc, numbers), footnotes };
};

const sourceLabel = (source: ProvenanceSource) =>
  source.kind === "resource" ? source.label : SOURCE_LABELS[source.kind];

export const footnotedMarkdown = (markdown: string, footnotes: ReadonlyArray<StoryFootnote>) => {
  const marked = markdown.replace(MARKER_PATTERN, "[$1]");

  return Array.match(footnotes, {
    onEmpty: () => marked,
    onNonEmpty: (listed) =>
      Array.join(
        [
          `${marked}\n\nSources:`,
          ...Array.map(
            listed,
            ({ number, source, url }) => `[${number}] ${sourceLabel(source)}: ${url}`,
          ),
        ],
        "\n",
      ),
  });
};
