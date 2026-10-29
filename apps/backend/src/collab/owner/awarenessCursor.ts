import type { Node } from "@tiptap/pm/model";
import type { Caret, RoomPositions } from "#collab/owner/awarenessTypes";
import { STORY_FRAGMENT, streamBlockId } from "@reintersect/story-doc";
import {
  absolutePositionToRelativePosition,
  relativePositionToAbsolutePosition,
} from "@tiptap/y-tiptap";
import { Array, Either, HashMap, Match, Option, pipe, Schema } from "effect";
import * as Y from "yjs";
import { blockIdOf } from "#collab/owner/blockIndex";

const ItemIdSchema = Schema.Struct({
  client: Schema.NonNegativeInt,
  clock: Schema.NonNegativeInt,
});

const RelativePositionJsonSchema = Schema.Struct({
  type: Schema.optional(Schema.NullOr(ItemIdSchema)),
  tname: Schema.optional(Schema.NullOr(Schema.Literal(STORY_FRAGMENT))),
  item: Schema.optional(Schema.NullOr(ItemIdSchema)),
  assoc: Schema.optional(Schema.NullOr(Schema.Int)),
});

export const CaretJsonSchema = Schema.Struct({
  anchor: RelativePositionJsonSchema,
  head: RelativePositionJsonSchema,
});

export type CaretJson = typeof CaretJsonSchema.Type;

type RelativePositionJson = typeof RelativePositionJsonSchema.Type;

type Run<E> =
  | { readonly _tag: "text"; readonly size: number }
  | { readonly _tag: "element"; readonly element: E };

type Pair = readonly [Y.XmlElement, Node];

interface PlacedBlock {
  readonly blockId: string;
  readonly end: number;
}

const textRun = (size: number) => ({ _tag: "text", size }) as const;

const elementRun = <E>(element: E) => ({ _tag: "element", element }) as const;

const appendRun = <E>(runs: ReadonlyArray<Run<E>>, next: Run<E>): Array<Run<E>> => {
  const last = Array.last(runs);

  if (next._tag === "text" && Option.isSome(last) && last.value._tag === "text") {
    return [...Array.dropRight(runs, 1), textRun(last.value.size + next.size)];
  }

  return [...runs, next];
};

const mergeRuns = <E>(runs: ReadonlyArray<Run<E>>) =>
  Array.filter(
    Array.reduce(runs, Array.empty<Run<E>>(), appendRun),
    (run) => run._tag === "element" || run.size > 0,
  );

const typeRunsOf = (type: Y.XmlFragment | Y.XmlElement) =>
  Option.map(
    Option.all(
      Array.map(type.toArray(), (child) =>
        Match.value(child).pipe(
          Match.when(
            Match.instanceOf(Y.XmlText),
            (text): Run<Y.XmlElement> => textRun(text.length),
          ),
          Match.when(
            (each): each is Y.XmlElement => each instanceof Y.XmlElement,
            (element): Run<Y.XmlElement> => elementRun(element),
          ),
          Match.option,
        ),
      ),
    ),
    mergeRuns,
  );

const nodeRunsOf = (node: Node) =>
  mergeRuns(
    Array.map(
      node.children,
      (child): Run<Node> => (child.isText ? textRun(child.nodeSize) : elementRun(child)),
    ),
  );

const pairRun = (
  typeRun: Run<Y.XmlElement>,
  nodeRun: Run<Node>,
): Option.Option<ReadonlyArray<Pair>> => {
  if (typeRun._tag === "text" && nodeRun._tag === "text") {
    return typeRun.size === nodeRun.size ? Option.some(Array.empty<Pair>()) : Option.none();
  }
  if (
    typeRun._tag === "element" &&
    nodeRun._tag === "element" &&
    typeRun.element.nodeName === nodeRun.element.type.name
  ) {
    return Option.map(pairsOf(typeRun.element, nodeRun.element), (inner) => [
      [typeRun.element, nodeRun.element] as const,
      ...inner,
    ]);
  }

  return Option.none();
};

const pairsOf = (
  type: Y.XmlFragment | Y.XmlElement,
  node: Node,
): Option.Option<ReadonlyArray<Pair>> =>
  Option.flatMap(typeRunsOf(type), (typeRuns) => {
    const nodeRuns = nodeRunsOf(node);

    if (typeRuns.length !== nodeRuns.length) return Option.none();

    return Option.map(Option.all(Array.zipWith(typeRuns, nodeRuns, pairRun)), Array.flatten);
  });

export const roomPositions = (doc: Y.Doc, projected: Node) => {
  const fragment = doc.getXmlFragment(STORY_FRAGMENT);

  return Option.map(
    pairsOf(fragment, projected),
    (pairs): RoomPositions => ({ doc, fragment, mapping: new Map(pairs) }),
  );
};

const absoluteOf = ({ doc, fragment, mapping }: RoomPositions, json: RelativePositionJson) =>
  pipe(
    Either.try(() =>
      relativePositionToAbsolutePosition(
        doc,
        fragment,
        Y.createRelativePositionFromJSON(json),
        mapping,
      ),
    ),
    Either.getRight,
    Option.flatMap(Option.fromNullable),
  );

const relativeOf = ({ fragment, mapping }: RoomPositions, pos: number) =>
  pipe(
    Either.try(() =>
      Y.relativePositionToJSON(absolutePositionToRelativePosition(pos, fragment, mapping)),
    ),
    Either.getRight,
    Option.flatMap(Schema.decodeUnknownOption(RelativePositionJsonSchema)),
  );

export const readCaret = (positions: RoomPositions, caret: CaretJson) =>
  Option.all({
    anchor: absoluteOf(positions, caret.anchor),
    head: absoluteOf(positions, caret.head),
  });

export const writeCaret = (positions: RoomPositions, { anchor, head }: Caret) =>
  Option.all({ anchor: relativeOf(positions, anchor), head: relativeOf(positions, head) });

const placedBlocks = (node: Node, start: number): ReadonlyArray<PlacedBlock> => {
  const [, placed] = Array.mapAccum(
    node.children,
    start,
    (pos, child) => [pos + child.nodeSize, { child, pos }] as const,
  );

  return Array.flatMap(placed, ({ child, pos }) => [
    ...Option.toArray(
      Option.map(blockIdOf(child), (blockId) => ({ blockId, end: pos + child.nodeSize - 1 })),
    ),
    ...(child.inlineContent ? [] : placedBlocks(child, pos + 1)),
  ]);
};

export const streamEnd = (doc: Node, streamId: string) => {
  const ends = HashMap.fromIterable(
    Array.map(placedBlocks(doc, 0), ({ blockId, end }) => [blockId, end] as const),
  );

  return pipe(
    Array.range(0, HashMap.size(ends)),
    Array.map((index) => HashMap.get(ends, streamBlockId(streamId, index))),
    Array.takeWhile((found) => Option.isSome(found)),
    Array.last,
    Option.flatten,
  );
};
