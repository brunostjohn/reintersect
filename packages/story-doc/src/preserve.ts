import type { Node } from "@tiptap/pm/model";
import type { Transform } from "@tiptap/pm/transform";
import type { Projection } from "./types.ts";
import { STORY_BLOCK_ID_ATTR, STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Option, Schema } from "effect";

export interface PreservesHiddenOptions {
  readonly projection: Pick<Projection, "anchors">;
  readonly coreTr: Transform;
  readonly scratch: Pick<Transform, "doc" | "mapping">;
}

export interface GatesMonotoneOptions {
  readonly before: Node;
  readonly after: Node;
}

interface BlockGate {
  readonly blockId: string;
  readonly gate: unknown;
}

export const preservesHidden = ({ projection, coreTr, scratch }: PreservesHiddenOptions) =>
  Array.every(Array.fromIterable(projection.anchors.values()), ({ coreFrom, coreTo }) => {
    const from = coreTr.mapping.map(coreFrom, 1);
    const to = coreTr.mapping.map(coreTo, -1);

    if (to <= from) return true;

    const start = scratch.mapping.map(from, 1);
    const end = scratch.mapping.map(to, -1);

    return (
      end >= start && scratch.doc.slice(start, end).content.eq(coreTr.doc.slice(from, to).content)
    );
  });

const blockGates = (parent: Node, inherited: unknown): ReadonlyArray<BlockGate> =>
  Array.flatMap(parent.children, (node) => {
    const gate = node.type.name === STORY_NODE.privateSection ? node.attrs.gate : inherited;
    const own = Option.map(
      Schema.decodeUnknownOption(Schema.NonEmptyString)(node.attrs[STORY_BLOCK_ID_ATTR]),
      (blockId) => ({ blockId, gate }),
    );

    return [...Option.toArray(own), ...(node.isTextblock ? [] : blockGates(node, gate))];
  });

export const widenedBlockIds = ({ before, after }: GatesMonotoneOptions) => {
  const earlier = new Map(
    Array.map(
      Array.reverse(blockGates(before, null)),
      ({ blockId, gate }) => [blockId, gate] as const,
    ),
  );

  return Array.filterMap(blockGates(after, null), ({ blockId, gate }) =>
    Option.liftPredicate(blockId, () =>
      Option.exists(Option.fromNullable(earlier.get(blockId)), (previous) => previous !== gate),
    ),
  );
};

export const gatesMonotone = (options: GatesMonotoneOptions) =>
  Array.isEmptyReadonlyArray(widenedBlockIds(options));
