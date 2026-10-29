import type { StoredStoryBlock } from "@reintersect/background-jobs";
import type {
  PublicChatTurn,
  PublicStoryAgent,
  PublicStoryRegion,
} from "@reintersect/effect/types";
import type { SharedCallTarget } from "@reintersect/tiptap/server";
import type { JSONContent } from "@tiptap/core";
import type {
  FrozenStoryLists,
  FrozenStoryRun,
  StoryBlockOwnership,
  StoryCleanContext,
} from "./types";
import { sanitizeSharedDocument } from "@reintersect/tiptap/server";
import { Array, HashMap, HashSet, Match, Option, pipe } from "effect";
import { cleanNode } from "./storyClean";
import { FrozenStoryUnit } from "./types";

export interface CleanedProse {
  readonly node: JSONContent;
  readonly fileIds: ReadonlyArray<string>;
}

export interface FrozenAgentRunBlock {
  readonly _tag: "agentRun";
  readonly id: string;
  readonly region: PublicStoryRegion;
  readonly title: string;
  readonly agent: PublicStoryAgent;
  readonly turns: ReadonlyArray<PublicChatTurn>;
}

export interface CleanStoryProseOptions {
  readonly units: ReadonlyArray<FrozenStoryUnit>;
  readonly context: StoryCleanContext;
}

export const cleanStoryProse = ({ units, context }: CleanStoryProseOptions) =>
  HashMap.fromIterable(
    Array.filterMap(Array.filter(units, FrozenStoryUnit.$is("Prose")), ({ blockId, node }) => {
      const cleaned = cleanNode(node, context);

      return Option.map(
        Array.head(cleaned.nodes),
        (kept) =>
          [blockId, { node: kept, fileIds: cleaned.fileIds } satisfies CleanedProse] as const,
      );
    }),
  );

export interface StoryBlocksOptions {
  readonly units: ReadonlyArray<FrozenStoryUnit>;
  readonly prose: HashMap.HashMap<string, CleanedProse>;
  readonly runs: HashMap.HashMap<string, FrozenStoryRun>;
  readonly agentRuns: ReadonlyArray<FrozenAgentRunBlock>;
  readonly lists: FrozenStoryLists;
  readonly origins: HashMap.HashMap<string, StoryBlockOwnership>;
  readonly teamId: string | null;
}

export const storyBlocks = ({
  units,
  prose,
  runs,
  agentRuns,
  lists,
  origins,
  teamId,
}: StoryBlocksOptions) => {
  const scope = {
    teamId,
    sharedIds: HashSet.empty<string>(),
    calls: HashMap.empty<string, SharedCallTarget>(),
  };
  const agentBlocks = HashMap.fromIterable(
    Array.map(agentRuns, (block) => [block.id, block] as const),
  );

  return Array.filterMap(
    units,
    FrozenStoryUnit.$match({
      Prose: ({ blockId, region }) =>
        Option.map(
          HashMap.get(prose, blockId),
          ({ node }): StoredStoryBlock => ({
            _tag: "prose",
            id: blockId,
            region,
            machine: Option.exists(HashMap.get(origins, blockId), ({ machine }) => machine),
            content: sanitizeSharedDocument(scope, { type: "doc", content: [node] }),
          }),
        ),
      Run: ({ blockId, region }) =>
        pipe(
          HashMap.get(runs, blockId),
          Option.filter(({ messages }) => messages.length > 0),
          Option.map(
            ({ circle, messages }): StoredStoryBlock => ({
              _tag: "messageRun",
              id: blockId,
              region,
              circle,
              messages,
            }),
          ),
        ),
      AgentRun: ({ blockId }) =>
        Option.map(HashMap.get(agentBlocks, blockId), (block): StoredStoryBlock => block),
      Live: ({ blockId, region, kind }) =>
        Match.value(kind).pipe(
          Match.withReturnType<Option.Option<StoredStoryBlock>>(),
          Match.when("conversations", () =>
            Option.some({ _tag: "conversations", id: blockId, region, items: lists.conversations }),
          ),
          Match.when("decisions", () =>
            Option.some({ _tag: "decisions", id: blockId, region, items: lists.decisions }),
          ),
          Match.exhaustive,
        ),
    }),
  );
};
