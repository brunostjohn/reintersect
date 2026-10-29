import type { Node } from "@tiptap/pm/model";
import type { Transform } from "@tiptap/pm/transform";
import type { StoryAgentOp } from "#ops/index";
import type { PendingWrite } from "./types.ts";
import { STORY_BLOCK_ID_ATTR } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, HashSet, Option, Predicate, Schema } from "effect";
import { childPositions, type LocatedNode } from "./anchors.ts";
import { blockIdOccurrences } from "./ids.ts";

export interface CarrySplitGatesOptions {
  readonly before: Node;
  readonly coreTr: Transform;
  readonly newBlockId: () => string;
}

const decodeBlockId = Schema.decodeUnknownOption(Schema.NonEmptyString);

const ownBlockId = (node: Node) => decodeBlockId(node.attrs[STORY_BLOCK_ID_ATTR]);

const holdsBlock = (node: Node, blockId: string): boolean =>
  Option.contains(ownBlockId(node), blockId) ||
  Array.some(node.children, (child) => holdsBlock(child, blockId));

const locatedWithin = (parent: Node, contentStart: number): ReadonlyArray<LocatedNode> =>
  Array.flatMap(childPositions(parent, contentStart), (child) => [
    child,
    ...locatedWithin(child.node, child.pos + 1),
  ]);

const bornBlocks = ({ before, coreTr }: CarrySplitGatesOptions, blockId: string) => {
  const existing = HashSet.fromIterable(
    Array.map(blockIdOccurrences(before), (each) => each.blockId),
  );

  return Option.match(
    Array.findFirst(childPositions(before, 0), ({ node }) => holdsBlock(node, blockId)),
    {
      onNone: () => [],
      onSome: ({ node, pos }) => {
        const from = coreTr.mapping.map(pos, -1);
        const to = coreTr.mapping.map(pos + node.nodeSize, 1);

        return Array.filter(
          locatedWithin(coreTr.doc, 0),
          (located) =>
            located.pos >= from &&
            located.pos + located.node.nodeSize <= to &&
            Predicate.hasProperty(located.node.attrs, STORY_BLOCK_ID_ATTR) &&
            !Option.exists(ownBlockId(located.node), (id) => HashSet.has(existing, id)),
        );
      },
    },
  );
};

const claimBlockId = ({ coreTr, newBlockId }: CarrySplitGatesOptions, { node, pos }: LocatedNode) =>
  Option.getOrElse(ownBlockId(node), () => {
    const blockId = newBlockId();

    coreTr.setNodeAttribute(pos, STORY_BLOCK_ID_ATTR, blockId);

    return blockId;
  });

const splitTargets = (options: CarrySplitGatesOptions, blockIds: ReadonlyArray<string>) =>
  Array.dedupe([
    ...blockIds,
    ...Array.map(
      Array.dedupeWith(
        Array.flatMap(blockIds, (blockId) => bornBlocks(options, blockId)),
        (left: LocatedNode, right: LocatedNode) => left.pos === right.pos,
      ),
      (located) => claimBlockId(options, located),
    ),
  ]);

export const carrySplitGates = (
  write: PendingWrite,
  options: CarrySplitGatesOptions,
): PendingWrite => ({
  ...write,
  request: {
    ...write.request,
    ops: Array.map(
      write.request.ops,
      (op): StoryAgentOp =>
        op._tag === "gateContent" ? { ...op, blockIds: splitTargets(options, op.blockIds) } : op,
    ),
  },
});
