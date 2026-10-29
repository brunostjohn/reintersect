import type { BlockRef, StoryBlockSlot } from "./schema.ts";
import type { InsertionPoint, LocatedBlock } from "./types.ts";
import { type StoryGate, StoryGateSchema } from "@reintersect/effect/schema";
import { STORY_BLOCK_ID_ATTR, STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Fragment, type Node } from "@tiptap/pm/model";
import { Array, HashSet, Match, Option, Predicate, pipe, Schema } from "effect";
import { childPositions } from "#anchors";

interface Scope {
  readonly parent: Node;
  readonly contentStart: number;
  readonly container: Option.Option<LocatedBlock>;
  readonly gate: StoryGate | null;
}

export const blockIdOf = (node: Node) =>
  Schema.decodeUnknownOption(Schema.NonEmptyString)(node.attrs[STORY_BLOCK_ID_ATTR]);

export const sectionGateOf = (node: Node) =>
  node.type.name === STORY_NODE.privateSection
    ? Schema.decodeUnknownOption(StoryGateSchema)(node.attrs.gate)
    : Option.none<StoryGate>();

export const descendants = (node: Node): ReadonlyArray<Node> =>
  Array.flatMap(node.children, (child) => [child, ...descendants(child)]);

export const blockIdsIn = (node: Node) => Array.filterMap([node, ...descendants(node)], blockIdOf);

export const docBlockIds = (doc: Node) =>
  HashSet.fromIterable(Array.flatMap(doc.children, blockIdsIn));

export const isRegionMarker = (node: Node) => node.type.name === STORY_NODE.region;

export const isStructural = (node: Node) =>
  isRegionMarker(node) || node.type.name === STORY_NODE.live;

const docScope = (doc: Node): Scope => ({
  parent: doc,
  contentStart: 0,
  container: Option.none(),
  gate: null,
});

const childScope = (located: LocatedBlock): Scope => ({
  parent: located.node,
  contentStart: located.pos + 1,
  container: Option.some(located),
  gate: Option.getOrElse(sectionGateOf(located.node), () => located.gate),
});

const locatedChildren = (scope: Scope) =>
  Array.map(
    childPositions(scope.parent, scope.contentStart),
    ({ node, pos }, index): LocatedBlock => ({
      node,
      pos,
      index,
      parent: scope.parent,
      container: scope.container,
      gate: scope.gate,
    }),
  );

const hasId = (blockId: string) => (located: LocatedBlock) =>
  Option.contains(blockIdOf(located.node), blockId);

const findIn = (scope: Scope, blockId: string): Option.Option<LocatedBlock> =>
  Array.findFirst(locatedChildren(scope), (located) =>
    Option.orElse(Option.liftPredicate(located, hasId(blockId)), () =>
      pipe(
        Option.liftPredicate(located, ({ node }) => !(node.isTextblock || node.isLeaf)),
        Option.flatMap((container) => findIn(childScope(container), blockId)),
      ),
    ),
  );

export const locateBlock = (doc: Node, blockId: string) => findIn(docScope(doc), blockId);

export const isDocLevel = (located: LocatedBlock) => Option.isNone(located.container);

export const slotOf = (located: LocatedBlock): StoryBlockSlot => ({
  parentId: pipe(
    located.container,
    Option.flatMap((container) => blockIdOf(container.node)),
    Option.getOrNull,
  ),
  afterId: pipe(
    Option.fromNullable(located.parent.maybeChild(located.index - 1)),
    Option.flatMap(blockIdOf),
    Option.getOrNull,
  ),
});

export const pointAfter = (located: LocatedBlock): InsertionPoint => ({
  pos: located.pos + located.node.nodeSize,
  docLevel: isDocLevel(located),
  gate: located.gate,
});

export const pointAt = (located: LocatedBlock): InsertionPoint => ({
  pos: located.pos,
  docLevel: isDocLevel(located),
  gate: located.gate,
});

const docStart = (doc: Node): InsertionPoint => ({
  pos: doc.firstChild?.nodeSize ?? 0,
  docLevel: true,
  gate: null,
});

export const insertionPoint = (doc: Node, ref: BlockRef) =>
  Match.value(ref).pipe(
    Match.when("start", () => Option.some(docStart(doc))),
    Match.when("end", () =>
      Option.some<InsertionPoint>({ pos: doc.content.size, docLevel: true, gate: null }),
    ),
    Match.orElse(({ blockId }) => Option.map(locateBlock(doc, blockId), pointAfter)),
  );

const scopeStart = (doc: Node, scope: Scope): InsertionPoint =>
  Option.match(scope.container, {
    onNone: () => docStart(doc),
    onSome: () => ({ pos: scope.contentStart, docLevel: false, gate: scope.gate }),
  });

export const slotPoint = (doc: Node, slot: StoryBlockSlot) =>
  pipe(
    Option.fromNullable(slot.parentId),
    Option.match({
      onNone: () => Option.some(docScope(doc)),
      onSome: (parentId) => Option.map(locateBlock(doc, parentId), childScope),
    }),
    Option.flatMap((scope) =>
      Option.match(Option.fromNullable(slot.afterId), {
        onNone: () => Option.some(scopeStart(doc, scope)),
        onSome: (afterId) =>
          Option.map(Array.findFirst(locatedChildren(scope), hasId(afterId)), pointAfter),
      }),
    ),
  );

export const removalTarget = (located: LocatedBlock): LocatedBlock =>
  Option.match(located.container, {
    onNone: () => located,
    onSome: (container) =>
      located.parent.childCount === 1 && !container.node.type.validContent(Fragment.empty)
        ? removalTarget(container)
        : located,
  });

export const refBlockId = (ref: BlockRef) =>
  Predicate.isString(ref) ? Option.none<string>() : Option.some(ref.blockId);

export const gatesOf = (gate: StoryGate | null) => Option.toArray(Option.fromNullable(gate));
