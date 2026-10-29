import type { Node } from "@tiptap/pm/model";
import { type StoryGate, StoryGateSchema } from "@reintersect/effect/schema";
import { blockRegions, StoryBlockIdSchema } from "@reintersect/story-doc";
import {
  STORY_BLOCK_ID_ATTR,
  STORY_GATE_MARK,
  STORY_NODE,
  type StoryMarkJson,
  type StoryNodeJson,
} from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, HashMap, HashSet, Option, Schema } from "effect";

export interface IndexedBlock {
  readonly node: Node;
  readonly ancestors: ReadonlyArray<string>;
  readonly gate: StoryGate | null;
}

export type BlockIndex = HashMap.HashMap<string, IndexedBlock>;

export interface BlockChanges {
  readonly created: ReadonlyArray<string>;
  readonly removed: ReadonlyArray<string>;
  readonly updated: ReadonlyArray<string>;
}

interface IndexScope {
  readonly ancestors: ReadonlyArray<string>;
  readonly gate: StoryGate | null;
}

const HIDDEN_TYPES: ReadonlySet<string> = new Set([
  STORY_NODE.hiddenBlock,
  STORY_NODE.hiddenInline,
]);

export const blockIdOf = (node: Node) =>
  Schema.decodeUnknownOption(StoryBlockIdSchema)(node.attrs[STORY_BLOCK_ID_ATTR]);

const sectionGateOf = (node: Node) =>
  node.type.name === STORY_NODE.privateSection
    ? Schema.decodeUnknownOption(StoryGateSchema)(node.attrs.gate)
    : Option.none<StoryGate>();

const blockChildren = (node: Node) => (node.inlineContent ? [] : node.children);

const entriesOf = (
  node: Node,
  scope: IndexScope,
): ReadonlyArray<readonly [string, IndexedBlock]> => {
  const gate = Option.getOrElse(sectionGateOf(node), () => scope.gate);
  const own = blockIdOf(node);
  const inner = {
    gate,
    ancestors: Option.match(own, {
      onNone: () => scope.ancestors,
      onSome: (blockId) => [blockId, ...scope.ancestors],
    }),
  };

  return [
    ...Option.toArray(
      Option.map(own, (blockId) => [blockId, { node, ancestors: scope.ancestors, gate }] as const),
    ),
    ...Array.flatMap(blockChildren(node), (child) => entriesOf(child, inner)),
  ];
};

export const indexBlocks = (doc: Node): BlockIndex =>
  HashMap.fromIterable(
    Array.flatMap(doc.children, (child) => entriesOf(child, { ancestors: [], gate: null })),
  );

export const blockRegionLookup = (doc: Node) => {
  const index = indexBlocks(doc);
  const topLevel = HashMap.fromIterable(
    Array.filterMap(blockRegions(doc), ({ node, region }) =>
      Option.map(blockIdOf(node), (blockId) => [blockId, region] as const),
    ),
  );

  return (blockId: string) =>
    Option.getOrNull(
      Option.flatMap(HashMap.get(index, blockId), ({ ancestors }) =>
        HashMap.get(
          topLevel,
          Option.getOrElse(Array.last(ancestors), () => blockId),
        ),
      ),
    );
};

export const subtreeBlockIds = (node: Node): ReadonlyArray<string> => [
  ...Option.toArray(blockIdOf(node)),
  ...Array.flatMap(blockChildren(node), subtreeBlockIds),
];

const parentOf = (block: IndexedBlock) => Option.getOrNull(Array.head(block.ancestors));

const blockChanged = (before: IndexedBlock, after: IndexedBlock) =>
  parentOf(before) !== parentOf(after) || !before.node.eq(after.node);

export const changedBlocks = (before: BlockIndex, after: BlockIndex): BlockChanges => ({
  created: Array.filter(Array.fromIterable(HashMap.keys(after)), (id) => !HashMap.has(before, id)),
  removed: Array.filter(Array.fromIterable(HashMap.keys(before)), (id) => !HashMap.has(after, id)),
  updated: Array.filterMap(Array.fromIterable(after), ([id, next]) =>
    Option.flatMap(HashMap.get(before, id), (previous) =>
      Option.liftPredicate(id, () => blockChanged(previous, next)),
    ),
  ),
});

export const changedIds = (changes: BlockChanges) =>
  HashSet.fromIterable([...changes.created, ...changes.removed, ...changes.updated]);

const markHidesFrom = (gate: StoryGate | null) => (mark: StoryMarkJson) =>
  mark.type === STORY_GATE_MARK && mark.attrs?.gate !== gate;

const visibleTo = (gate: StoryGate | null) => (node: StoryNodeJson) =>
  !(
    HIDDEN_TYPES.has(node.type) ||
    (node.type === STORY_NODE.privateSection && node.attrs?.gate !== gate) ||
    Array.some(node.marks ?? [], markHidesFrom(gate))
  );

const visibleJsonOf = (node: StoryNodeJson, gate: StoryGate | null): StoryNodeJson =>
  Option.match(Option.fromNullable(node.content), {
    onNone: () => node,
    onSome: (content) => ({
      ...node,
      content: Array.map(Array.filter(content, visibleTo(gate)), (child) =>
        visibleJsonOf(child, gate),
      ),
    }),
  });

export const visibleBlockJson = ({ node, gate }: IndexedBlock) => {
  const json: StoryNodeJson = node.toJSON();

  return visibleJsonOf(json, gate);
};
