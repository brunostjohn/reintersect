import type { StoryBlockOriginSummary, StoryOpResult } from "@reintersect/story-doc";
import type { Node } from "@tiptap/pm/model";
import { StoryBlockIdSchema } from "@reintersect/story-doc";
import { STORY_BLOCK_ID_ATTR } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, HashMap, HashSet, Option, Schema } from "effect";

export type BlockOrigins = HashMap.HashMap<string, StoryBlockOriginSummary>;

export const NO_BLOCK_ORIGINS: BlockOrigins = HashMap.empty();

const UNKNOWN_AGENT_BLOCK: StoryBlockOriginSummary = {
  owner: "writer",
  humanAuthored: false,
  lastHumanEditAt: null,
  lastAgentWriteId: null,
};

const UNKNOWN_PERSON_BLOCK: StoryBlockOriginSummary = {
  owner: "person",
  humanAuthored: false,
  lastHumanEditAt: null,
  lastAgentWriteId: null,
};

export const blockIdOf = (node: Node) =>
  Schema.decodeUnknownOption(StoryBlockIdSchema)(node.attrs[STORY_BLOCK_ID_ATTR]);

export const blockIdsIn = (node: Node): ReadonlyArray<string> => [
  ...Option.toArray(blockIdOf(node)),
  ...Array.flatMap(node.children, blockIdsIn),
];

interface ChangedBlocksOptions {
  readonly before: Node;
  readonly after: Node;
  readonly touched: ReadonlyArray<string>;
}

const changedBlocks = ({ before, after, touched }: ChangedBlocksOptions) => {
  const earlier = HashSet.fromIterable(blockIdsIn(before));
  const later = HashSet.fromIterable(blockIdsIn(after));

  return {
    created: Array.filter(blockIdsIn(after), (blockId) => !HashSet.has(earlier, blockId)),
    updated: Array.filter(
      Array.dedupe(touched),
      (blockId) => HashSet.has(earlier, blockId) && HashSet.has(later, blockId),
    ),
    removed: Array.filter(blockIdsIn(before), (blockId) => !HashSet.has(later, blockId)),
  };
};

const withoutRemoved = (origins: BlockOrigins, removed: ReadonlyArray<string>) =>
  Array.reduce(removed, origins, (current, blockId) => HashMap.remove(current, blockId));

export interface AgentOriginsOptions {
  readonly origins: BlockOrigins;
  readonly before: Node;
  readonly after: Node;
  readonly results: ReadonlyArray<StoryOpResult>;
  readonly writeId: string;
  readonly requestedByMemberId: string | null;
  readonly at: number;
}

export const agentOrigins = ({
  origins,
  before,
  after,
  results,
  writeId,
  requestedByMemberId,
  at,
}: AgentOriginsOptions) => {
  const changed = changedBlocks({
    before,
    after,
    touched: Array.flatMap(results, (result) => (result._tag === "applied" ? result.blockIds : [])),
  });
  const requested = requestedByMemberId !== null;
  const created = Array.reduce(changed.created, origins, (current, blockId) =>
    HashMap.set(current, blockId, {
      owner: requested ? "requested" : "writer",
      humanAuthored: false,
      lastHumanEditAt: requested ? at : null,
      lastAgentWriteId: writeId,
    }),
  );
  const updated = Array.reduce(changed.updated, created, (current, blockId) => {
    const previous = Option.getOrElse(HashMap.get(current, blockId), () => UNKNOWN_AGENT_BLOCK);

    return HashMap.set(current, blockId, {
      ...previous,
      lastHumanEditAt: requested ? at : previous.lastHumanEditAt,
      lastAgentWriteId: writeId,
    });
  });

  return withoutRemoved(updated, changed.removed);
};

export interface PersonOriginsOptions {
  readonly origins: BlockOrigins;
  readonly before: Node;
  readonly after: Node;
  readonly edited: ReadonlyArray<string>;
  readonly at: number;
}

export const personOrigins = ({ origins, before, after, edited, at }: PersonOriginsOptions) => {
  const changed = changedBlocks({ before, after, touched: edited });
  const created = Array.reduce(changed.created, origins, (current, blockId) =>
    HashMap.set(current, blockId, {
      owner: "person",
      humanAuthored: true,
      lastHumanEditAt: at,
      lastAgentWriteId: null,
    }),
  );
  const updated = Array.reduce(changed.updated, created, (current, blockId) =>
    HashMap.set(current, blockId, {
      ...Option.getOrElse(HashMap.get(current, blockId), () => UNKNOWN_PERSON_BLOCK),
      lastHumanEditAt: at,
    }),
  );

  return withoutRemoved(updated, changed.removed);
};
