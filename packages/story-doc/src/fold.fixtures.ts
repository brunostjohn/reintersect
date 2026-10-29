import type { StoryRegionKind } from "@reintersect/effect/schema";
import type { Node } from "@tiptap/pm/model";
import type { StoryAgentOp } from "#ops/index";
import type { FoldOptions, FoldViewInput, PendingWrite, Projection, Signature } from "./types.ts";
import { circleStoryGate, pairStoryGate } from "@reintersect/effect/schema";
import {
  STORY_ANCHOR_ID_ATTR,
  STORY_BLOCK_ID_ATTR,
  STORY_NODE,
  type StoryNodeJson,
} from "@reintersect/tiptap/isomorphic/story/attrs";
import { Fragment } from "@tiptap/pm/model";
import { Array, Either, Option, pipe } from "effect";
import { storyTestSchema, testProjectOptions } from "#testing/index";
import { childPositions, type LocatedNode } from "./anchors.ts";
import { normalizeView } from "./normalize.ts";
import { project } from "./project.ts";

interface ViewInputOptions {
  readonly core: Node;
  readonly signature: Signature;
  readonly next: Node;
}

export const TEAM = circleStoryGate("team1");

export const PAIR = pairStoryGate("alice", "bob");

export const schema = storyTestSchema();

export const projected = (core: Node, signature: Signature) =>
  Either.getOrThrow(project(core, testProjectOptions(signature)));

export const anchorIdOf = (projection: Projection, regionKey: string) =>
  pipe(
    Array.fromIterable(projection.anchors.values()),
    Array.findFirst((anchor) => anchor.regionKey === regionKey),
    Option.map((anchor) => anchor.id),
    Option.getOrThrow,
  );

export const hiddenBlock = (id: string): StoryNodeJson => ({
  type: STORY_NODE.hiddenBlock,
  attrs: { [STORY_ANCHOR_ID_ATTR]: id },
});

export const hiddenInline = (id: string): StoryNodeJson => ({
  type: STORY_NODE.hiddenInline,
  attrs: { [STORY_ANCHOR_ID_ATTR]: id },
});

export const region = (blockId: string, kind: StoryRegionKind): StoryNodeJson => ({
  type: STORY_NODE.region,
  attrs: { blockId, kind },
});

export const viewInput = ({ core, signature, next }: ViewInputOptions) => {
  const projection = projected(core, signature);

  return { signature, base: projection.doc, next, projection, projectedFrom: core };
};

export const normalizedNext = (view: FoldViewInput) =>
  Either.getOrThrow(
    normalizeView({ base: view.base, next: view.next, projection: view.projection, schema }),
  );

export const blockIds = () => {
  const ids = Array.range(1, 10_000).values();

  return () => `new${ids.next().value}`;
};

export const foldOptions = (overrides: Partial<FoldOptions> & Pick<FoldOptions, "core">) => ({
  schema,
  views: [],
  writes: [],
  newBlockId: blockIds(),
  isProtected: () => false,
  now: 1000,
  streams: new Map(),
  ...overrides,
});

export const agentWrite = (
  writeId: string,
  ...ops: Array.NonEmptyReadonlyArray<StoryAgentOp>
): PendingWrite => ({
  request: {
    origin: {
      kind: "agent",
      writeId,
      passGate: null,
      revisionId: null,
      steerId: null,
      requestedByMemberId: null,
    },
    ops,
    durability: "applied",
  },
  passGateCovers: () => true,
  absorbSource: () => Option.none(),
});

const joinTextRuns = (node: Node): Node =>
  node.isLeaf ? node : node.copy(Fragment.fromArray(Array.map(node.children, joinTextRuns)));

export const docJson = (node: Node) => joinTextRuns(node).toJSON();

export const nodeJson = (json: StoryNodeJson) => docJson(schema.nodeFromJSON(json));

const located = (parent: LocatedNode): ReadonlyArray<LocatedNode> =>
  Array.flatMap(childPositions(parent.node, parent.pos + 1), (child) => [child, ...located(child)]);

export const blockOf = (doc: Node, blockId: string) =>
  pipe(
    located({ node: doc, pos: -1 }),
    Array.findFirst(({ node }) => node.attrs[STORY_BLOCK_ID_ATTR] === blockId),
    Option.getOrThrow,
  );

export const textOf = (doc: Node, blockId: string) => blockOf(doc, blockId).node.textContent;

export const childIds = (doc: Node) =>
  Array.map(doc.children, (child) => child.attrs[STORY_BLOCK_ID_ATTR] ?? null);
