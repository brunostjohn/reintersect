import type { JSONContent } from "@tiptap/core";
import type { StoryCleanInput } from "./types";
import { PUBLIC_STORY_QUOTE_NODE } from "@reintersect/effect/types";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, HashSet, Option, pipe, Record, Schema, String, Struct } from "effect";
import {
  fileKey,
  STORY_CITE_MARK,
  StoryChartKeysSchema,
  StoryCiteAttrsSchema,
  StoryQuoteKeysSchema,
} from "./storyKeys";

const MEDIA_NODE_TYPES: ReadonlySet<string> = new Set(["image", "file", "video"]);

const SERVER_ONLY_ATTRS: ReadonlyMap<string, ReadonlyArray<string>> = new Map([
  [PUBLIC_STORY_QUOTE_NODE, ["keys"]],
  [STORY_NODE.chart, ["keys", "machine"]],
]);

const DocAttrsSchema = Schema.Record({ key: Schema.String, value: Schema.Unknown });

const DocMarkSchema = Schema.Struct({
  type: Schema.String,
  attrs: Schema.optionalWith(DocAttrsSchema, { exact: true }),
});

const StoryDocNodeSchema: Schema.Schema<StoryCleanInput> = Schema.Struct({
  type: Schema.optionalWith(Schema.String, { exact: true }),
  attrs: Schema.optionalWith(DocAttrsSchema, { exact: true }),
  content: Schema.optionalWith(
    Schema.Array(Schema.suspend((): Schema.Schema<StoryCleanInput> => StoryDocNodeSchema)),
    { exact: true },
  ),
  marks: Schema.optionalWith(Schema.Array(DocMarkSchema), { exact: true }),
  text: Schema.optionalWith(Schema.String, { exact: true }),
});

const KEPT_CELL_TYPES: ReadonlySet<string> = new Set(["tableCell", "tableHeader"]);

const MediaIdSchema = Schema.Struct({ id: Schema.NonEmptyString });

const WHITESPACE_START = /^\s/;

const WHITESPACE_END = /\s$/;

const WHITESPACE_ONLY = /^\s*$/;

type Marks = NonNullable<JSONContent["marks"]>;

interface Inline {
  readonly node: JSONContent;
  readonly keys: ReadonlyArray<string>;
  readonly dropped: boolean;
  readonly deletable: boolean;
}

interface Segment {
  readonly nodes: ReadonlyArray<JSONContent>;
  readonly cited: boolean;
  readonly dropped: boolean;
}

interface Edge {
  readonly pick: (nodes: ReadonlyArray<JSONContent>) => Option.Option<JSONContent>;
  readonly pattern: RegExp;
}

interface Trims {
  readonly start: boolean;
  readonly end: boolean;
}

const START: Edge = { pick: Array.head, pattern: WHITESPACE_START };

const END: Edge = { pick: Array.last, pattern: WHITESPACE_END };

const citeOf = (node: JSONContent) =>
  pipe(
    Array.findFirst(node.marks ?? [], ({ type }) => type === STORY_CITE_MARK),
    Option.flatMap(({ attrs }) => Schema.decodeUnknownOption(StoryCiteAttrsSchema)(attrs)),
  );

const inlineOf = (live: HashSet.HashSet<string>) => (node: JSONContent) =>
  Option.match(citeOf(node), {
    onNone: (): Inline => ({ node, keys: [], dropped: false, deletable: false }),
    onSome: ({ keys, machine, deletable }): Inline => ({
      node,
      keys,
      deletable: machine && deletable,
      dropped:
        machine &&
        Array.isNonEmptyReadonlyArray(keys) &&
        Array.every(keys, (key) => !HashSet.has(live, key)),
    }),
  });

const keysEquivalence = Array.getEquivalence(String.Equivalence);

const sameKeys = (left: Inline, right: Inline) => keysEquivalence(left.keys, right.keys);

const segmentsOf = (inline: Array.NonEmptyReadonlyArray<Inline>) =>
  Array.map(
    Array.groupWith(inline, sameKeys),
    (group): Segment => ({
      nodes: Array.map(group, ({ node }) => node),
      cited: Array.isNonEmptyReadonlyArray(Array.headNonEmpty(group).keys),
      dropped: Array.headNonEmpty(group).dropped,
    }),
  );

const spacedAt = (segment: Option.Option<Segment>, { pick, pattern }: Edge) =>
  Option.exists(
    segment,
    ({ nodes, cited }) =>
      !cited &&
      Option.exists(pick(nodes), (node) => node.type === "text" && pattern.test(node.text ?? "")),
  );

const isDropped = (segment: Option.Option<Segment>) =>
  Option.exists(segment, ({ dropped }) => dropped);

const trimsAt = (segments: ReadonlyArray<Segment>, index: number): Trims => {
  const at = (offset: number) => Array.get(segments, index + offset);

  return {
    start: isDropped(at(-1)) && spacedAt(at(0), START),
    end: isDropped(at(1)) && !spacedAt(at(2), START) && spacedAt(at(0), END),
  };
};

const trimText = (node: JSONContent, { start, end }: Trims) => {
  const text = node.text ?? "";
  const kept = text.slice(start ? 1 : 0, end ? Math.max(text.length - 1, 0) : text.length);

  return Option.map(
    Option.liftPredicate(kept, (rest) => rest.length > 0),
    (rest) => ({ ...node, text: rest }),
  );
};

const keptSegment = (segments: ReadonlyArray<Segment>, segment: Segment, index: number) => {
  const trims = trimsAt(segments, index);

  return Array.filterMap(segment.nodes, (node, position) =>
    node.type === "text"
      ? trimText(node, {
          start: trims.start && position === 0,
          end: trims.end && position === segment.nodes.length - 1,
        })
      : Option.some(node),
  );
};

const isBlankText = (node: JSONContent) =>
  node.type === "text" && WHITESPACE_ONLY.test(node.text ?? "");

const emptiedOfCitations = (
  segments: ReadonlyArray<Segment>,
  kept: ReadonlyArray<ReadonlyArray<JSONContent>>,
) =>
  Option.match(
    Array.findFirstIndex(segments, ({ cited }) => cited),
    {
      onNone: () => false,
      onSome: (first) =>
        Array.every(segments, ({ cited, dropped }) => !cited || dropped) &&
        Array.every(Array.flatten(Array.drop(kept, first + 1)), isBlankText),
    },
  );

const trimSentences = (children: ReadonlyArray<JSONContent>, live: HashSet.HashSet<string>) =>
  Array.match(Array.map(children, inlineOf(live)), {
    onEmpty: () => Option.some(Array.empty<JSONContent>()),
    onNonEmpty: (inline) => {
      const segments = segmentsOf(inline);
      const kept = Array.map(segments, (segment, index) =>
        segment.dropped ? Array.empty<JSONContent>() : keptSegment(segments, segment, index),
      );
      const deletable = Array.some(inline, ({ deletable: whole }) => whole);
      const anyDropped = Array.some(segments, ({ dropped }) => dropped);

      return deletable && anyDropped && emptiedOfCitations(segments, kept)
        ? Option.none()
        : Option.some(Array.flatten(kept));
    },
  });

const quoteLive = (node: JSONContent, live: HashSet.HashSet<string>) =>
  Option.exists(Schema.decodeUnknownOption(StoryQuoteKeysSchema)(node.attrs), ({ keys }) =>
    Array.every(keys, (key) => HashSet.has(live, key)),
  );

const chartLive = (node: JSONContent, live: HashSet.HashSet<string>) =>
  Option.exists(
    Schema.decodeUnknownOption(StoryChartKeysSchema)(node.attrs),
    ({ keys, machine }) => !machine || Array.every(keys, (key) => HashSet.has(live, key)),
  );

const mediaLive = (node: JSONContent, live: HashSet.HashSet<string>) =>
  Option.match(Schema.decodeUnknownOption(MediaIdSchema)(node.attrs), {
    onNone: () => true,
    onSome: ({ id }) => HashSet.has(live, fileKey(id)),
  });

const emptiedBlock = (node: JSONContent) =>
  KEPT_CELL_TYPES.has(node.type ?? "")
    ? Option.some({ ...node, content: [{ type: "paragraph" }] })
    : Option.none<JSONContent>();

const prunedChildren = (node: JSONContent, live: HashSet.HashSet<string>) => {
  const children = node.content ?? [];
  const inlineBlock = Array.some(children, ({ type }) => type === "text");
  const trimmed = inlineBlock ? trimSentences(children, live) : Option.some(children);

  if (Option.isNone(trimmed)) return emptiedBlock(node);

  const pruned = Array.filterMap(trimmed.value, (child) => pruneStoryNode(child, live));
  const emptied = inlineBlock
    ? Array.every(pruned, isBlankText)
    : Array.isNonEmptyReadonlyArray(children) && pruned.length === 0;

  return emptied ? emptiedBlock(node) : Option.some({ ...node, content: pruned });
};

export const pruneStoryNode = (
  node: JSONContent,
  live: HashSet.HashSet<string>,
): Option.Option<JSONContent> => {
  if (node.type === PUBLIC_STORY_QUOTE_NODE && !quoteLive(node, live)) return Option.none();
  if (node.type === STORY_NODE.chart && !chartLive(node, live)) return Option.none();
  if (MEDIA_NODE_TYPES.has(node.type ?? "") && !mediaLive(node, live)) return Option.none();
  if (node.content === undefined) return Option.some(node);

  return prunedChildren(node, live);
};

const publicMarks = (marks: Marks) => Array.filter(marks, ({ type }) => type !== STORY_CITE_MARK);

export const publicStoryNode = (node: JSONContent): JSONContent => {
  const { marks, content, attrs, ...rest } = node;
  const shownMarks = publicMarks(marks ?? []);
  const serverOnly = SERVER_ONLY_ATTRS.get(node.type ?? "") ?? [];
  const shownAttrs =
    attrs === undefined
      ? attrs
      : Record.filter(attrs, (_, key) => !Array.contains(serverOnly, key));

  return {
    ...rest,
    ...(shownAttrs === undefined ? {} : { attrs: shownAttrs }),
    ...(Array.isNonEmptyReadonlyArray(shownMarks) ? { marks: shownMarks } : {}),
    ...(content === undefined ? {} : { content: Array.map(content, publicStoryNode) }),
  };
};

const storyJsonContent = (node: StoryCleanInput): JSONContent => ({
  ...Struct.omit(node, "marks", "content"),
  ...(node.marks === undefined ? {} : { marks: Array.map(node.marks, (mark) => ({ ...mark })) }),
  ...(node.content === undefined ? {} : { content: Array.map(node.content, storyJsonContent) }),
});

export const storyDocOf = (document: unknown) =>
  Option.map(Schema.decodeUnknownOption(StoryDocNodeSchema)(document), storyJsonContent);
