import type { JSONContent } from "@tiptap/core";
import type { TextAnchor, TextRange } from "#isomorphic/anchor/index.ts";
import { Array, Option, Order, pipe, Schema } from "effect";
import { projectAnchorText, resolveTextAnchor } from "#isomorphic/anchor/index.ts";

export const TEXT_REACTION_MARK_TYPE = "textReaction";

export const TextReactionMarkerStackSchema = Schema.Struct({
  emojis: Schema.Array(Schema.String),
  overflow: Schema.Number,
  count: Schema.Number,
});

export type TextReactionMarkerStack = typeof TextReactionMarkerStackSchema.Type;

export const TextReactionMarkAttrsSchema = Schema.Struct({
  key: Schema.String,
  marker: Schema.NullOr(TextReactionMarkerStackSchema),
});

export type TextReactionMarkAttrs = typeof TextReactionMarkAttrsSchema.Type;

export interface TextReactionMarkTarget {
  readonly key: string;
  readonly anchor: TextAnchor;
  readonly marker: TextReactionMarkerStack;
}

interface MarkedRange extends TextRange {
  readonly key: string;
  readonly marker: TextReactionMarkerStack;
  readonly markerAt: number;
}

interface PositionedChild {
  readonly child: JSONContent;
  readonly offset: number;
}

interface MarkTextReactionsOptions {
  readonly content: JSONContent;
  readonly targets: readonly TextReactionMarkTarget[];
}

const projectedLength = (node: JSONContent) => projectAnchorText(node).length;

const descends = (node: JSONContent) =>
  node.type !== "text" && (node.content?.length ?? 0) > 0 && projectedLength(node) > 0;

const positionedChildren = (node: JSONContent, start: number): readonly PositionedChild[] =>
  Array.mapAccum(node.content ?? [], start, (offset, child) => [
    offset + projectedLength(child),
    { child, offset },
  ])[1];

const textSegments = (node: JSONContent, start: number): readonly TextRange[] => {
  if (node.type === "text") return [{ start, end: start + (node.text ?? "").length }];
  if (!descends(node)) return [];

  return Array.flatMap(positionedChildren(node, start), ({ child, offset }) =>
    textSegments(child, offset),
  );
};

const lastCoveredEnd = (segments: readonly TextRange[], range: TextRange) =>
  pipe(
    Array.filter(segments, (segment) => segment.start < range.end && segment.end > range.start),
    Array.map((segment) => Math.min(segment.end, range.end)),
    Array.match({
      onEmpty: () => Option.none<number>(),
      onNonEmpty: (ends) => Option.some(Array.max(ends, Order.number)),
    }),
  );

const byLength = Order.mapInput(Order.number, (range: MarkedRange) => range.end - range.start);

const markText = (node: JSONContent, start: number, ranges: readonly MarkedRange[]) => {
  const text = node.text ?? "";
  const end = start + text.length;
  const cuts = pipe(
    [start, end, ...Array.flatMap(ranges, (range) => [range.start, range.end])],
    Array.filter((cut) => cut >= start && cut <= end),
    Array.dedupe,
    Array.sort(Order.number),
  );

  return Array.filterMap(Array.zip(cuts, Array.drop(cuts, 1)), ([from, to]) => {
    if (to <= from) return Option.none();

    const piece = { ...node, text: text.slice(from - start, to - start) };

    return Option.some(
      Option.match(
        Array.findFirst(ranges, (range) => range.start <= from && to <= range.end),
        {
          onNone: () => piece,
          onSome: (range): JSONContent => ({
            ...piece,
            marks: [
              ...(node.marks ?? []),
              {
                type: TEXT_REACTION_MARK_TYPE,
                attrs: { key: range.key, marker: to === range.markerAt ? range.marker : null },
              },
            ],
          }),
        },
      ),
    );
  });
};

const markNode = (
  node: JSONContent,
  start: number,
  ranges: readonly MarkedRange[],
): JSONContent[] => {
  if (node.type === "text") return markText(node, start, ranges);
  if (!descends(node)) return [node];

  return [
    {
      ...node,
      content: Array.flatMap(positionedChildren(node, start), ({ child, offset }) =>
        markNode(child, offset, ranges),
      ),
    },
  ];
};

export const markTextReactions = ({ content, targets }: MarkTextReactionsOptions) => {
  if (targets.length === 0) return content;

  const text = projectAnchorText(content);
  const segments = textSegments(content, 0);
  const ranges = pipe(
    Array.filterMap(targets, ({ key, anchor, marker }) =>
      pipe(
        Option.fromNullable(resolveTextAnchor({ text, anchor })),
        Option.flatMap((range) =>
          Option.map(lastCoveredEnd(segments, range), (markerAt) => ({
            ...range,
            key,
            marker,
            markerAt,
          })),
        ),
      ),
    ),
    Array.sort(byLength),
  );

  if (!Array.isNonEmptyReadonlyArray(ranges)) return content;

  return markNode(content, 0, ranges)[0] ?? content;
};
