import type { StoryLiveKind, StoryRegionKind } from "@reintersect/effect/schema";
import type { Node } from "@tiptap/pm/model";
import type { StoryAgentOp, StoryOpResult, StoryWriteOrigin } from "./schema.ts";
import type { ApplyWriteOptions } from "./types.ts";
import { circleStoryGate, pairStoryGate } from "@reintersect/effect/schema";
import { STORY_NODE, type StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Transform } from "@tiptap/pm/transform";
import { Array, Option } from "effect";
import { storyTestSchema } from "#testing/index";
import { applyWrite } from "./apply.ts";
import { blockHash } from "./hash.ts";
import { blockIdOf, locateBlock } from "./locate.ts";

interface RunOptions {
  readonly doc: Node;
  readonly ops: Array.NonEmptyReadonlyArray<StoryAgentOp>;
  readonly origin?: Partial<StoryWriteOrigin>;
  readonly options?: Partial<ApplyWriteOptions>;
}

export const TEAM = circleStoryGate("team1");

export const OTHER = circleStoryGate("team2");

export const PAIR = pairStoryGate("alice", "bob");

export const region = (blockId: string | null, kind: StoryRegionKind): StoryNodeJson => ({
  type: STORY_NODE.region,
  attrs: { blockId, kind },
});

export const live = (blockId: string | null, kind: StoryLiveKind): StoryNodeJson => ({
  type: STORY_NODE.live,
  attrs: { blockId, kind },
});

export const agentOrigin = (overrides: Partial<StoryWriteOrigin> = {}): StoryWriteOrigin => ({
  kind: "agent",
  writeId: "w1",
  passGate: null,
  revisionId: null,
  steerId: null,
  requestedByMemberId: null,
  ...overrides,
});

export const idSequence = () => {
  const ids = Array.range(1, 10_000).values();

  return () => `new${ids.next().value}`;
};

export const writeOptions = (overrides: Partial<ApplyWriteOptions> = {}): ApplyWriteOptions => ({
  schema: storyTestSchema(),
  isProtected: () => false,
  passGateCovers: () => true,
  newBlockId: idSequence(),
  now: 1000,
  streams: new Map(),
  absorbSource: () => Option.none(),
  ...overrides,
});

export const run = ({ doc, ops, origin = {}, options = {} }: RunOptions) => {
  const tr = new Transform(doc);
  const outcome = applyWrite(
    tr,
    { origin: agentOrigin(origin), ops, durability: "applied" },
    writeOptions(options),
  );

  tr.doc.check();

  return { ...outcome, doc: tr.doc };
};

export const appliedOf = (result: StoryOpResult | undefined) => {
  if (result?._tag !== "applied")
    throw new Error(`Expected an applied result, got ${result?._tag}`);

  return result;
};

export const nodeOf = (doc: Node, blockId: string) =>
  Option.getOrThrow(locateBlock(doc, blockId)).node;

export const hashOf = (doc: Node, blockId: string) => blockHash(nodeOf(doc, blockId));

export const childIds = (node: Node) =>
  Array.map(node.children, (child) => Option.getOrNull(blockIdOf(child)));

export const childTypes = (node: Node) => Array.map(node.children, (child) => child.type.name);
